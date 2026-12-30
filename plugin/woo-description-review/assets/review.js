/* Description review box on the product edit screen. No build step, no dependencies. */
( function () {
	'use strict';

	const config = window.wdrConfig;
	const root = document.getElementById( 'wdr-app' );
	if ( ! config || ! root ) {
		return;
	}

	let state = config.state;
	let busy = '';
	let message = null;
	let saveTimer = 0;
	let saving = null; // The draft save that is on its way, if any.
	let editorTouched = false;

	/** Small DOM helper. Text always goes through textContent, never innerHTML. */
	function el( tag, props, ...children ) {
		const node = document.createElement( tag );
		Object.entries( props || {} ).forEach( ( [ key, value ] ) => {
			if ( key.startsWith( 'on' ) ) {
				node.addEventListener( key.slice( 2 ), value );
			} else if ( key in node && key !== 'list' ) {
				node[ key ] = value;
			} else {
				node.setAttribute( key, value );
			}
		} );
		node.append( ...children.filter( ( child ) => child !== null && child !== undefined ) );
		return node;
	}

	// Same rule as WDR_Text::words(), so both columns agree and list dashes are not words.
	const words = ( text ) => ( text.match( /[\p{L}\p{N}]+(?:[.,'’-][\p{L}\p{N}]+)*/gu ) || [] ).length;
	const countLabel = ( n ) => n + ( n === 1 ? ' word' : ' words' );

	/* The WordPress description editor above the box. */
	/* TinyMCE's own "dirty" flag is reset by every WordPress autosave, so keep our own. */
	function watchEditor() {
		const touch = () => {
			editorTouched = true;
		};
		const watch = ( mce ) => {
			mce.on( 'input undo redo paste cut drop', touch );
			mce.on( 'ExecCommand', ( event ) => {
				if ( ! /focus|undolevel/i.test( event.command ) ) {
					touch();
				}
			} );
		};
		const field = document.getElementById( 'content' );
		if ( field ) {
			field.addEventListener( 'input', touch );
		}
		// The text-mode toolbar is built after this script runs.
		document.addEventListener( 'click', ( event ) => {
			if ( event.target.closest( '#qt_content_toolbar, #insert-media-button' ) ) {
				touch();
			}
		} );
		// WordPress loads TinyMCE after this script too, and announces each editor through jQuery.
		const ready = window.tinymce && window.tinymce.get( 'content' );
		if ( ready ) {
			watch( ready );
		} else if ( window.jQuery ) {
			window.jQuery( document ).on( 'tinymce-editor-init', ( event, mce ) => mce.id === 'content' && watch( mce ) );
		}
	}
	/* Returns false, and leaves the editor alone, when someone typed there while the request ran. */
	function syncEditor( html ) {
		if ( editorTouched ) {
			return false;
		}
		const field = document.getElementById( 'content' );
		if ( field ) {
			field.value = html;
		}
		const mce = window.tinymce && window.tinymce.get( 'content' );
		if ( mce ) {
			mce.setContent( window.switchEditors ? window.switchEditors.wpautop( html ) : html );
			mce.setDirty( false );
			mce.undoManager.clear();
			mce.nodeChanged(); // Refreshes the word count below the editor.
		}
		editorTouched = false;
		return true;
	}
	function publish( next ) {
		if ( ! syncEditor( next.live.html ) ) {
			throw Object.assign( new Error( 'Your store is updated. The description editor on this page still holds text you typed meanwhile. Copy it if you need it, then reload the page. Updating the product now would publish the editor text.' ), { state: next } );
		}
		return next;
	}

	async function call( method, path, body ) {
		let response;
		try {
			response = await fetch( config.root + 'wdr/v1/products/' + config.productId + path, {
				method,
				credentials: 'same-origin',
				headers: { 'Content-Type': 'application/json', 'X-WP-Nonce': config.nonce },
				body: body ? JSON.stringify( body ) : undefined,
			} );
		} catch ( error ) {
			throw new Error( /accept|restore/.test( path )
				? 'The shop did not answer, so it is not clear whether the change was saved. Reload the page to see the current description.'
				: 'The shop did not answer. Check your connection and try again. Your live description was not changed.' );
		}
		let data = null;
		try {
			data = await response.json();
		} catch ( error ) {
			// Handled below: a non-JSON answer is always a failure here.
		}
		if ( ! response.ok || ! data ) {
			if ( data && data.code === 'rest_cookie_invalid_nonce' ) {
				throw new Error( 'This page has been open for too long. Reload it and try again.' );
			}
			throw new Error( data && data.message ? data.message : 'The shop returned an unexpected answer. Reload the page to see the current state.' );
		}
		return data;
	}

	async function run( name, task, done ) {
		if ( busy ) {
			return;
		}
		clearTimeout( saveTimer );
		busy = name;
		message = null;
		const field = root.querySelector( '.wdr-draft' );
		const typed = field ? field.value : null;
		let unsaved = field !== null && typed !== state.draft.text;
		setBusy();
		let focus = '';
		await saving; // A save on its way changes the revision number that the next request needs.
		try {
			state = await task();
			if ( done ) {
				message = { type: 'done', text: done.text };
				focus = done.focus;
			}
		} catch ( error ) {
			message = { type: 'error', text: error.message };
			if ( error.state ) {
				state = error.state;
				unsaved = false;
			} else if ( typed !== null && state.draft ) {
				state.draft.text = typed; // A failed request must never cost the person their edits.
			}
		}
		busy = '';
		render();
		if ( message && message.type === 'error' && unsaved && state.draft ) {
			scheduleSave();
		}
		const target = focus && root.querySelector( focus );
		if ( target ) {
			target.focus( { preventScroll: true } );
		}
	}

	/* Freeze the box while a request runs, without redrawing it. */
	function setBusy() {
		root.classList.add( 'wdr-is-busy' );
		root.setAttribute( 'aria-busy', 'true' );
		root.querySelectorAll( 'button, input, textarea' ).forEach( ( node ) => {
			node.disabled = true;
		} );
		const note = root.querySelector( '.wdr-note' );
		if ( note ) {
			note.textContent = {
				generate: 'Writing a draft from the product data…',
				revise: 'Revising the draft…',
				accept: 'Publishing the new description…',
				restore: 'Restoring the previous description…',
				discard: 'Discarding the draft…',
			}[ busy ];
		}
	}

	const draftText = () => root.querySelector( '.wdr-draft' ).value;

	const generate = () => run( 'generate', () => call( 'POST', '/generate' ), {
		text: 'Draft ready. Your store still shows the current description.',
		focus: '.wdr-draft',
	} );
	const revise = ( instruction ) => {
		if ( ! instruction.trim() ) {
			root.querySelector( '.wdr-ask input' ).focus();
			return;
		}
		const text = draftText();
		run( 'revise', () => call( 'POST', '/revise', { text, instruction, revision: state.draft.revision } ), {
			text: 'Draft revised. Your store still shows the current description.',
			focus: '.wdr-draft',
		} );
	};
	const blockedByEditor = () => {
		if ( ! editorTouched ) {
			return false;
		}
		message = {
			type: 'error',
			text: 'The product description editor on this page has unsaved changes. Update the product or reload the page first, so nothing you typed is lost.',
		};
		captureDraft();
		render();
		return true;
	};
	const accept = () => {
		if ( blockedByEditor() ) {
			return;
		}
		const text = draftText();
		run( 'accept', async () => {
			return publish( await call( 'POST', '/accept', { text, revision: state.draft.revision } ) );
		}, { text: 'Published. The old description is kept, and one click brings it back.', focus: '.wdr-restore' } );
	};
	const restore = () => {
		if ( blockedByEditor() ) {
			return;
		}
		run( 'restore', async () => {
			return publish( await call( 'POST', '/restore', { live_hash: state.live.hash } ) );
		}, { text: 'Switched. Your store shows the other version now, and this one is kept.', focus: '.wdr-restore' } );
	};
	const discard = () => run( 'discard', () => call( 'DELETE', '/draft' ), {
		text: 'Draft discarded. Nothing changed in your store.',
		focus: '.wdr-generate',
	} );

	function captureDraft() {
		const field = root.querySelector( '.wdr-draft' );
		if ( field && state.draft ) {
			state.draft.text = field.value;
		}
	}

	/* Save manual edits after a short pause, one request at a time, keeping the cursor in place. */
	function onDraftInput( event ) {
		root.querySelector( '.wdr-draft-count' ).textContent = countLabel( words( event.target.value ) );
		scheduleSave();
	}
	function scheduleSave() {
		clearTimeout( saveTimer );
		saveTimer = setTimeout( saveDraft, 700 );
	}
	function saveDraft() {
		const field = root.querySelector( '.wdr-draft' );
		if ( busy || saving || ! state.draft || ! field || ! field.value.trim() ) {
			return;
		}
		const text = field.value;
		saving = call( 'POST', '/draft', { text, revision: state.draft.revision } ).then( ( next ) => {
			state = next;
			if ( ! busy ) {
				showWarnings();
				if ( message ) {
					showMessage( null );
				}
			}
		} ).catch( ( error ) => {
			if ( ! busy ) {
				showMessage( { type: 'error', text: error.message } );
			}
		} ).finally( () => {
			saving = null;
			if ( ! busy && field.isConnected && field.value !== text ) {
				scheduleSave();
			}
		} );
	}

	function showMessage( value ) {
		message = value;
		const box = root.querySelector( '.wdr-status' );
		box.replaceChildren();
		if ( value ) {
			box.append( el( 'div', { className: 'wdr-message is-' + value.type }, el( 'p', {}, value.text ) ) );
		}
	}
	function showWarnings() {
		const box = root.querySelector( '.wdr-warnings' );
		if ( ! box ) {
			return;
		}
		const list = ( state.draft && state.draft.warnings ) || [];
		box.replaceChildren( ...list.map( ( item ) => el( 'div', { className: 'wdr-message is-warning' }, el( 'p', {}, item.message ) ) ) );
	}

	function button( label, className, onclick ) {
		return el( 'button', { type: 'button', className: 'button ' + className, onclick }, label );
	}

	function factsList() {
		const list = el( 'dl', { className: 'wdr-facts' } );
		state.facts.forEach( ( fact ) => {
			list.append( el( 'dt', {}, fact.label ), el( 'dd', {}, fact.value ) );
		} );
		return list;
	}

	function proposedSide() {
		if ( ! state.draft ) {
			return el( 'section', { className: 'wdr-side', 'aria-labelledby': 'wdr-new-title' },
				el( 'div', { className: 'wdr-head' }, el( 'h3', { id: 'wdr-new-title' }, 'Product data the draft will use' ) ),
				factsList(),
				el( 'p', { className: 'wdr-hint' }, state.enough
					? 'The draft appears here, next to the current text. Nothing is published until you accept it.'
					: 'There is not much to write from yet. Add a category or attributes such as material, size or care, then update the product.' ),
				button( 'Generate description', 'button-primary wdr-generate', generate )
			);
		}
		const input = el( 'input', {
			type: 'text',
			maxLength: 300,
			placeholder: 'Ask for a change',
			'aria-label': 'Ask for a change to the draft',
			onkeydown: ( event ) => {
				if ( event.key === 'Enter' ) {
					event.preventDefault(); // Enter must not submit the whole product form.
					revise( input.value );
				}
			},
		} );
		return el( 'section', { className: 'wdr-side', 'aria-labelledby': 'wdr-new-title' },
			el( 'div', { className: 'wdr-head' },
				el( 'h3', { id: 'wdr-new-title' }, 'Draft, not published' ),
				el( 'span', { className: 'wdr-count wdr-draft-count' }, countLabel( words( state.draft.text ) ) )
			),
			el( 'textarea', {
				className: 'wdr-draft',
				value: state.draft.text,
				rows: 8,
				'aria-label': 'Draft description, you can edit it',
				oninput: onDraftInput,
			} ),
			el( 'div', { className: 'wdr-warnings', role: 'status' } ),
			el( 'div', { className: 'wdr-revise' },
				button( 'Shorter', '', () => revise( 'shorter' ) ),
				button( 'Longer', '', () => revise( 'longer' ) ),
				button( 'Bullet points', '', () => revise( 'bullet points' ) ),
				button( 'Plainer', '', () => revise( 'plainer' ) ),
				el( 'div', { className: 'wdr-ask' }, input, button( 'Revise', '', () => revise( input.value ) ) )
			),
			state.mode === 'demo' ? el( 'p', { className: 'wdr-hint wdr-demo-hint' }, 'In demo mode these buttons rebuild the text from the product data and replace your own edits.' ) : null
		);
	}

	function actions() {
		const bar = el( 'div', { className: 'wdr-actions' } );
		if ( state.draft ) {
			bar.append( button( 'Accept and publish', 'button-primary wdr-accept', accept ), button( 'Discard draft', 'wdr-discard', discard ) );
		}
		if ( state.previous && ! state.draft ) {
			bar.append( button( 'Restore previous description', 'wdr-restore', restore ) );
		}
		bar.append( el( 'p', { className: 'wdr-note' }, ! state.draft ? '' : 'Shoppers keep seeing the current text until you accept.' +
			( state.previous ? ' Accepting replaces the previous version kept for this product.' : '' ) ) );
		if ( state.product_url ) {
			bar.append( el( 'a', { href: state.product_url, target: '_blank', rel: 'noopener' }, 'View in store' ) );
		}
		return bar;
	}

	function render() {
		root.classList.remove( 'wdr-is-busy' );
		root.removeAttribute( 'aria-busy' );
		if ( config.isNew || ! state ) {
			root.replaceChildren( el( 'div', { className: 'wdr-side' }, el( 'p', { className: 'wdr-hint' }, 'Save the product once, then you can generate a description from its data.' ) ) );
			return;
		}
		let status = root.querySelector( '.wdr-status' );
		if ( ! status ) {
			status = el( 'div', { className: 'wdr-status', role: 'status' } );
		}
		root.replaceChildren(
			el( 'div', { className: 'wdr-bar' },
				el( 'span', { className: 'wdr-mode' }, state.mode === 'demo' ? 'Demo mode, no AI model connected' : 'Connected to OpenAI' ),
				el( 'span', {}, state.mode === 'demo' ? 'Drafts are built by fixed rules from the product data' : 'Model: ' + state.model )
			),
			status,
			el( 'div', { className: 'wdr-compare' },
				el( 'section', { className: 'wdr-side wdr-live', 'aria-labelledby': 'wdr-live-title' },
					el( 'div', { className: 'wdr-head' },
						el( 'h3', { id: 'wdr-live-title' }, 'In your store now' ),
						el( 'span', { className: 'wdr-count' }, countLabel( state.live.words ) )
					),
					el( 'p', { className: 'wdr-text' + ( state.live.text ? '' : ' is-empty' ) }, state.live.text || 'This product has no description.' )
				),
				proposedSide()
			),
			actions()
		);
		showMessage( message );
		showWarnings();
	}

	watchEditor();
	render();
}() );

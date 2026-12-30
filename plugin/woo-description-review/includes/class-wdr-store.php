<?php
/** Product-level draft and single reversible snapshot. */
defined( 'ABSPATH' ) || exit;

final class WDR_Store {
	public static function draft( $id ) {
		$draft = get_post_meta( $id, '_wdr_draft', true );
		return is_array( $draft ) ? $draft : null;
	}

	public static function previous( $id ) {
		$previous = get_post_meta( $id, '_wdr_previous', true );
		return is_array( $previous ) ? $previous : null;
	}

	public static function hash( $html ) {
		return hash( 'sha256', $html );
	}

	public static function conflict() {
		return new WP_Error( 'wdr_revision', 'The draft changed or was discarded. Reload the product before continuing.', array( 'status' => 409 ) );
	}

	private static function failed() {
		return new WP_Error( 'wdr_save_failed', 'The store could not save the change. Reload the product and try again.', array( 'status' => 500 ) );
	}

	/**
	 * Serialize short writes only. A model request can take seconds, so check
	 * the revision again here after it returns. A crashed writer expires.
	 */
	public static function write( $id, $expected, $callback ) {
		global $wpdb;
		$key   = '_wdr_lock_' . $id;
		$token = time() . ':' . wp_generate_uuid4();
		$wpdb->query( $wpdb->prepare( "DELETE FROM $wpdb->options WHERE option_name = %s AND option_value < %s", $key, (string) ( time() - 60 ) ) );
		$locked = $wpdb->query( $wpdb->prepare( "INSERT IGNORE INTO $wpdb->options (option_name, option_value, autoload) VALUES (%s, %s, 'no')", $key, $token ) );
		if ( ! $locked ) {
			return false === $locked ? self::failed() : self::conflict();
		}
		try {
			wp_cache_delete( $id, 'post_meta' );
			wp_cache_delete( $id, 'posts' );
			if ( self::draft( $id ) !== $expected ) {
				return self::conflict();
			}
			return $callback();
		} finally {
			$wpdb->delete( $wpdb->options, array( 'option_name' => $key, 'option_value' => $token ) );
		}
	}

	public static function save( $id, $draft ) {
		$draft['revision'] = isset( $draft['revision'] ) ? $draft['revision'] + 1 : wp_rand( 1, 1000000000 );
		$draft['updated']  = time();
		return update_post_meta( $id, '_wdr_draft', wp_slash( $draft ) ) ? true : self::failed();
	}

	public static function discard( $id ) {
		return delete_post_meta( $id, '_wdr_draft' ) ? true : self::failed();
	}

	public static function changed() {
		return new WP_Error( 'wdr_live_changed', 'The live description changed. Someone else may have edited it. Reload the product to see the current text.', array( 'status' => 409 ) );
	}

	public static function swap( $id, $draft = null, $text = null ) {
		global $wpdb;
		$live     = get_post_field( 'post_content', $id, 'raw' );
		$previous = self::previous( $id );
		if ( $draft ) {
			if ( self::hash( $live ) !== $draft['base_hash'] ) {
				return self::changed();
			}
			$next = WDR_Text::to_html( $text );
		} elseif ( $previous ) {
			$next = $previous['html'];
		} else {
			return new WP_Error( 'wdr_no_previous', 'There is no previous description to restore.', array( 'status' => 409 ) );
		}

		$snapshot = array(
			'html'      => $live,
			'live_hash' => self::hash( $next ),
		);
		if ( $snapshot !== $previous && ! update_post_meta( $id, '_wdr_previous', wp_slash( $snapshot ) ) ) {
			return self::failed();
		}

		// A conditional, single-column update preserves arbitrary original HTML
		// byte for byte, without save filters or changes to other product fields.
		// HEX also prevents case-insensitive database collations matching edits.
		if ( $next !== $live ) {
			$result = $wpdb->query(
				$wpdb->prepare(
					"UPDATE $wpdb->posts SET post_content = %s WHERE ID = %d AND post_type = 'product' AND HEX(post_content) = HEX(%s)",
					$next, $id, $live
				)
			);
			if ( ! $result ) {
				if ( $previous ) {
					update_post_meta( $id, '_wdr_previous', wp_slash( $previous ) );
				} else {
					delete_post_meta( $id, '_wdr_previous' );
				}
				return false === $result ? self::failed() : self::changed();
			}
			clean_post_cache( $id );
			wc_delete_product_transients( $id );
		}
		return $draft ? self::discard( $id ) : true;
	}
}

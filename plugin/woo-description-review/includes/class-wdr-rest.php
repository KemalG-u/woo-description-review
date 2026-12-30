<?php
/** Authenticated product review endpoints. */
defined( 'ABSPATH' ) || exit;

final class WDR_REST {
	public static function register() {
		$routes = array(
			''         => 'GET',
			'generate' => 'POST',
			'revise'   => 'POST',
			'draft'    => 'POST, DELETE',
			'accept'   => 'POST',
			'restore'  => 'POST',
		);
		foreach ( $routes as $action => $methods ) {
			register_rest_route(
				'wdr/v1',
				'/products/(?P<id>\d+)' . ( $action ? '/' . $action : '' ),
				array(
					'methods'             => $methods,
					'permission_callback' => static function ( $request ) use ( $action ) {
						$id = (int) $request->get_url_params()['id'];
						return $id && 'product' === get_post_type( $id ) && current_user_can( 'edit_post', $id )
							&& ( ! in_array( $action, array( 'accept', 'restore' ), true )
								|| 'publish' !== get_post_status( $id ) || current_user_can( 'publish_products' ) );
					},
					'callback'            => static function ( $request ) use ( $action ) {
						$id = (int) $request->get_url_params()['id'];
						if ( $action ) {
							$result = self::change( $id, $action, $request );
							if ( is_wp_error( $result ) ) {
								return $result;
							}
						}
						return self::state( $id );
					},
				)
			);
		}
	}

	private static function description( $html ) {
		$text = WDR_Text::plain( $html );
		return array(
			'html'  => $html,
			'text'  => $text,
			'words' => WDR_Text::words( $text ),
			'hash'  => WDR_Store::hash( $html ),
		);
	}

	public static function state( $id ) {
		$writer   = WDR_Writer::active();
		$facts    = WDR_Facts::from_product( wc_get_product( $id ) );
		$draft    = WDR_Store::draft( $id );
		$previous = WDR_Store::previous( $id );
		if ( $draft ) {
			$items = WDR_Text::unsupported_numbers( $draft['text'], $facts );
			if ( $items ) {
				$draft['warnings'][] = array(
					'code'    => 'unsupported_numbers',
					'message' => 'Not in the product data, please check: ' . implode( ', ', $items ) . '.',
					'items'   => $items,
				);
			}
			$draft['words'] = WDR_Text::words( $draft['text'] );
			unset( $draft['updated'], $draft['model'], $draft['base_hash'] );
		}
		return array(
			'mode'        => $writer->source,
			'model'       => $writer->model,
			'live'        => self::description( get_post_field( 'post_content', $id, 'raw' ) ),
			'draft'       => $draft,
			'previous'    => $previous ? self::description( $previous['html'] ) : null,
			'facts'       => WDR_Facts::rows( $facts ),
			'enough'      => WDR_Facts::enough( $facts ),
			'product_url' => get_permalink( $id ),
		);
	}

	private static function change( $id, $action, $request ) {
		$old = WDR_Store::draft( $id );
		if ( 'restore' === $action ) {
			$seen = $request['live_hash'];
			return WDR_Store::write( $id, $old, static function () use ( $id, $seen ) {
				// Reject a duplicate swap from a stale tab. An intervening manual
				// edit must still be swapped into the previous slot, never lost.
				$previous = WDR_Store::previous( $id );
				$current  = WDR_Store::hash( get_post_field( 'post_content', $id, 'raw' ) );
				if ( null !== $seen && $current !== $seen && $current === ( $previous['live_hash'] ?? null ) ) {
					return WDR_Store::changed();
				}
				return WDR_Store::swap( $id );
			} );
		}
		$delete = 'DELETE' === $request->get_method();
		if ( 'generate' !== $action && ( ! $delete || $request->has_param( 'revision' ) ) ) {
			$revision = $request['revision'];
			if ( ! $old || ! ( is_int( $revision ) || ( is_string( $revision ) && ctype_digit( $revision ) ) ) || (int) $revision !== $old['revision'] ) {
				return WDR_Store::conflict();
			}
		}
		if ( $delete ) {
			return WDR_Store::write( $id, $old, static function () use ( $id, $old ) {
				return $old ? WDR_Store::discard( $id ) : true;
			} );
		}
		$draft = $old;
		if ( 'generate' !== $action ) {
			$text = WDR_Text::clean( $request['text'] );
			if ( is_wp_error( $text ) ) {
				return $text;
			}
			if ( 'accept' === $action ) {
				return WDR_Store::write( $id, $old, static function () use ( $id, $old, $text ) {
					return WDR_Store::swap( $id, $old, $text );
				} );
			}
		}

		$warnings = array();
		if ( 'draft' !== $action ) {
			$writer = WDR_Writer::active();
			$facts  = WDR_Facts::from_product( wc_get_product( $id ) );
			if ( ! WDR_Facts::enough( $facts ) ) {
				return new WP_Error( 'wdr_not_enough_data', 'Add a category or an attribute such as material or size, then update the product and try again.', array( 'status' => 422 ) );
			}
			if ( 'generate' === $action ) {
				$draft['base_hash'] = WDR_Store::hash( get_post_field( 'post_content', $id, 'raw' ) );
				$output             = $writer->generate( $facts );
			} else {
				$instruction = is_string( $request['instruction'] ) ? WDR_Text::plain( $request['instruction'] ) : '';
				if ( '' === $instruction || mb_strlen( $instruction, 'UTF-8' ) > 300 ) {
					return new WP_Error( 'wdr_instruction', 'Enter a revision request of up to 300 characters.', array( 'status' => 400 ) );
				}
				$output = $writer->revise( $facts, $text, $instruction );
			}
			if ( is_wp_error( $output ) ) {
				return $output;
			}
			$text = WDR_Text::clean( $output, true, $warnings );
			if ( is_wp_error( $text ) ) {
				return $text;
			}
			$draft['source'] = $writer->source;
			$draft['model']  = $writer->model;
		}
		$draft['text']     = $text;
		$draft['warnings'] = $warnings;
		return WDR_Store::write( $id, $old, static function () use ( $id, $draft ) {
			return WDR_Store::save( $id, $draft );
		} );
	}
}

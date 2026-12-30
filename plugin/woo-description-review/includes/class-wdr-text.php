<?php
/** Plain text boundaries for both writers and the review editor. */
defined( 'ABSPATH' ) || exit;

final class WDR_Text {
	const LIMIT = 5000;

	public static function plain( $text ) {
		$text = html_entity_decode( (string) $text, ENT_QUOTES | ENT_HTML5, 'UTF-8' );
		$text = str_replace( array( "\r\n", "\r", "\t" ), array( "\n", "\n", ' ' ), $text );
		$text = preg_replace( '/[\x00-\x09\x0B-\x1F\x7F-\x9F]/u', '', $text );
		// Normalize HTML list spacing without collapsing blank lines typed in the editor.
		$text = preg_replace( '~</li>\s*(?=<li\b)~i', '</li>', $text );
		$text = preg_replace( '~<br\s*/?>|</(?:p|li|div|h[1-6])>~i', "$0\n", $text );
		$text = preg_replace( '~<li\b[^<>]*>~i', '- ', $text );
		// "Fits <10 cm" is text, not a tag. Only complete tags are removed; output is escaped anyway.
		$text = preg_replace( '~<(?![a-z/!?][^<>]*>)~i', "\x01", $text );
		return trim( str_replace( "\x01", '<', wp_strip_all_tags( $text ) ) );
	}

	public static function clean( $text, $model = false, &$warnings = array() ) {
		if ( ! is_string( $text ) || ( ! $model && mb_strlen( $text, 'UTF-8' ) > self::LIMIT ) ) {
			return new WP_Error( 'wdr_invalid_text', 'Enter up to 5,000 characters of plain text.', array( 'status' => 400 ) );
		}
		$text = self::plain( $text );
		if ( '' === $text ) {
			return new WP_Error( 'wdr_empty_text', 'Enter a description before continuing.', array( 'status' => 400 ) );
		}
		if ( mb_strlen( $text, 'UTF-8' ) > self::LIMIT ) {
			$prefix = mb_substr( $text, 0, self::LIMIT + 1, 'UTF-8' );
			$cut    = preg_replace( '/^(.+[.!?])(?=\s).*$/us', '$1', $prefix );
			$text   = rtrim( mb_substr( $cut, 0, self::LIMIT, 'UTF-8' ) );
			$warnings[] = array(
				'code'    => 'truncated',
				'message' => 'The draft exceeded 5,000 characters and was shortened. Check the ending before accepting.',
				'items'   => array(),
			);
		}
		return $text;
	}

	public static function to_html( $text ) {
		$blocks = array();
		$lines  = array();
		$list   = false;
		foreach ( explode( "\n", $text . "\n" ) as $line ) {
			$line   = trim( $line );
			$bullet = 0 === strpos( $line, '- ' );
			if ( $lines && ( '' === $line || $bullet !== $list ) ) {
				$blocks[] = $list ? '<ul><li>' . implode( '</li><li>', $lines ) . '</li></ul>' : '<p>' . implode( ' ', $lines ) . '</p>';
				$lines    = array();
			}
			if ( '' !== $line ) {
				$list = $bullet;
				// Keep shortcodes literal even when the theme runs do_shortcode().
				$lines[] = str_replace( array( '[', ']' ), array( '&#91;', '&#93;' ), esc_html( $bullet ? trim( substr( $line, 2 ) ) : $line ) );
			}
		}
		return implode( "\n", $blocks );
	}

	public static function words( $text ) {
		return preg_match_all( '/[\p{L}\p{N}]+(?:[.,\'’-][\p{L}\p{N}]+)*/u', $text );
	}

	private static function quantities( $text ) {
		preg_match_all( '/(?<![\pL\pN])\d+(?:[.,]\d+)?\s*(?:%|°\s*[cf]|ml|cl|dl|l|lit(?:er|re)s?|mg|kg|g|lb[s]?|oz|mm|cm|km|m|inches|inch|in|ft|yd|[cf]|mah|kw|w|v|hz|gb|tb|hours?|minutes?|days?|years?|pcs|pieces?|packs?|pockets?)(?![\pL\pN])/iu', $text, $matches );
		$items = array();
		foreach ( $matches[0] as $match ) {
			$items[ strtolower( preg_replace( '/\s+/u', '', $match ) ) ] = $match;
		}
		return $items;
	}

	private static function numbers( $text ) {
		preg_match_all( '/\d+(?:[.,]\d+)*/', $text, $matches );
		return array_unique( $matches[0] );
	}

	/** Quantities ("500 ml") and bare numbers ("3 front pockets") that the product data does not contain. */
	public static function unsupported_numbers( $text, $facts ) {
		$known         = array();
		$known_numbers = array();
		array_walk_recursive(
			$facts,
			static function ( $value ) use ( &$known, &$known_numbers ) {
				$known        += self::quantities( (string) $value );
				$known_numbers = array_merge( $known_numbers, self::numbers( (string) $value ) );
			}
		);
		$items = array_values( array_diff_key( self::quantities( $text ), $known ) );
		foreach ( array_diff( self::numbers( $text ), $known_numbers ) as $number ) {
			if ( ! array_intersect( array( $number ), self::numbers( implode( ' ', $items ) ) ) ) {
				$items[] = $number;
			}
		}
		return $items;
	}
}

<?php
/** Extract bounded, readable facts without copying the live description. */
defined( 'ABSPATH' ) || exit;

final class WDR_Facts {
	private static function field( $value ) {
		return mb_substr( preg_replace( '/\s+/u', ' ', WDR_Text::plain( $value ) ), 0, 180, 'UTF-8' );
	}

	public static function from_product( $product ) {
		$price = $product->get_price();
		$facts = array(
			'name'       => self::field( $product->get_name( 'edit' ) ),
			'price'      => '' === $price ? '' : self::field( wc_format_localized_price( $price ) . ' ' . get_woocommerce_currency() ),
			'categories' => array(),
			'attributes' => array(),
		);
		$terms = get_the_terms( $product->get_id(), 'product_cat' );
		if ( is_array( $terms ) ) {
			foreach ( $terms as $term ) {
				$name = self::field( $term->name );
				if ( '' !== $name && 'uncategorized' !== $term->slug && 0 !== strcasecmp( $name, 'Uncategorized' ) ) {
					$facts['categories'][] = $name;
				}
			}
		}
		foreach ( $product->get_attributes() as $attribute ) {
			$label = self::field( wc_attribute_label( $attribute->get_name(), $product ) );
			$raw   = $attribute->is_taxonomy() ? wp_list_pluck( (array) $attribute->get_terms(), 'name' ) : $attribute->get_options();
			$values = array_filter( array_map( array( self::class, 'field' ), $raw ), 'strlen' );
			if ( '' !== $label && $values ) {
				$facts['attributes'][ $label ] = array_values( $values );
			}
		}
		return $facts;
	}

	public static function enough( $facts ) {
		return ! empty( $facts['categories'] ) || ! empty( $facts['attributes'] );
	}

	public static function rows( $facts ) {
		$rows = array();
		$fields = array(
			'Name'       => $facts['name'],
			'Price'      => $facts['price'],
			'Categories' => implode( ', ', $facts['categories'] ),
		);
		foreach ( $fields as $label => $value ) {
			if ( '' !== $value ) {
				$rows[] = array(
					'label' => $label,
					'value' => $value,
				);
			}
		}
		foreach ( $facts['attributes'] as $label => $values ) {
			$rows[] = array(
				'label' => (string) $label,
				'value' => implode( ', ', $values ),
			);
		}
		return $rows;
	}
}

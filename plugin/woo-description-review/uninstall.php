<?php
/** Remove only review metadata. Keep all product content. */
defined( 'WP_UNINSTALL_PLUGIN' ) || exit;

global $wpdb;
$wdr_keys = $wpdb->get_col( $wpdb->prepare( "SELECT DISTINCT meta_key FROM $wpdb->postmeta WHERE meta_key LIKE %s", $wpdb->esc_like( '_wdr_' ) . '%' ) );
foreach ( $wdr_keys as $wdr_key ) {
	delete_post_meta_by_key( $wdr_key );
}

<?php
/** Test-only fixtures, loaded once by the Playground blueprint. */
require_once '/wordpress/wp-load.php';

foreach ( array( 'administrator', 'subscriber', 'contributor', 'shop_manager' ) as $role ) {
	wp_insert_user( array(
		'user_login' => $role,
		'user_pass'  => 'password',
		'role'       => $role,
	) );
}
$manager = get_user_by( 'login', 'shop_manager' );
$manager->add_cap( 'publish_products', false );

$mug = get_page_by_path( 'stoneware-mug', OBJECT, 'product' );
wp_update_post( wp_slash( array(
	'ID'           => $mug->ID,
	'post_content' => '<p>İzmir ☕ 🧡 &amp; çay <strong>C:\shop\\mug</strong></p>' . "\n" . '<p title="a &amp; b">Ölçü: 350 ml.</p>',
) ) );

$test_id = wp_insert_post( array(
	'post_type'   => 'product',
	'post_title'  => 'Temporary title',
	'post_status' => 'publish',
) );
global $wpdb;
$wpdb->update( $wpdb->posts, array( 'post_title' => '<b>Small</b> <script>neverCopy()</script> &amp; ' . str_repeat( 'Ü', 6000 ) ), array( 'ID' => $test_id ) );
clean_post_cache( $test_id );
$attribute_id = wc_create_attribute( array( 'name' => 'Finish', 'slug' => 'finish' ) );
register_taxonomy( 'pa_finish', 'product' );
$term = wp_insert_term( 'Soft matte', 'pa_finish' );
$attribute = new WC_Product_Attribute();
$attribute->set_id( $attribute_id );
$attribute->set_name( 'pa_finish' );
$attribute->set_options( array( $term['term_id'] ) );
$test_product = wc_get_product( $test_id );
$test_product->set_attributes( array( $attribute ) );
$test_product->save();
update_option( 'wdr_fixture_id', $test_id );

<?php
/**
 * Fictional demo products. Runs once, inside the Playground blueprint and the tests.
 */
require_once '/wordpress/wp-load.php';

update_option( 'woocommerce_coming_soon', 'no' );
update_option( 'woocommerce_onboarding_profile', array( 'skipped' => true ) );
update_option( 'woocommerce_task_list_hidden', 'yes' );
update_option( 'woocommerce_show_marketplace_suggestions', 'no' );
update_option( 'woocommerce_allow_tracking', 'no' );
update_option( 'blogname', 'Harbor & Pine (demo shop)' );
delete_transient( '_wc_activation_redirect' );

$wdr_products = array(
	array(
		'slug'        => 'linen-apron',
		'name'        => 'Washed Linen Apron',
		'price'       => '48',
		'category'    => 'Kitchen',
		'description' => 'Apron. Linen. Good quality, nice for cooking. Has pockets. Order now!!',
		'attributes'  => array(
			'Material' => array( '100% washed linen' ),
			'Color'    => array( 'Oat', 'Moss' ),
			'Pockets'  => array( '2 front pockets' ),
			'Size'     => array( '70 x 85 cm' ),
			'Care'     => array( 'Machine wash at 30 C' ),
		),
	),
	array(
		'slug'        => 'stoneware-mug',
		'name'        => 'Speckled Stoneware Mug',
		'price'       => '22',
		'category'    => 'Tableware',
		'description' => 'mug, 350ml',
		'attributes'  => array(
			'Material' => array( 'Glazed stoneware' ),
			'Capacity' => array( '350 ml' ),
			'Color'    => array( 'Sand', 'Slate' ),
			'Care'     => array( 'Dishwasher safe' ),
		),
	),
	array(
		'slug'        => 'desk-tray',
		'name'        => 'Desk Tray',
		'price'       => '35',
		'category'    => '',
		'description' => 'New product, text to follow.',
		'attributes'  => array(),
	),
);

foreach ( $wdr_products as $wdr_item ) {
	if ( get_page_by_path( $wdr_item['slug'], OBJECT, 'product' ) ) {
		continue;
	}
	$wdr_product = new WC_Product_Simple();
	$wdr_product->set_name( $wdr_item['name'] );
	$wdr_product->set_slug( $wdr_item['slug'] );
	$wdr_product->set_regular_price( $wdr_item['price'] );
	$wdr_product->set_description( $wdr_item['description'] );
	$wdr_product->set_status( 'publish' );
	if ( $wdr_item['category'] ) {
		$wdr_term = term_exists( $wdr_item['category'], 'product_cat' );
		$wdr_term = $wdr_term ? $wdr_term : wp_insert_term( $wdr_item['category'], 'product_cat' );
		$wdr_product->set_category_ids( array( (int) $wdr_term['term_id'] ) );
	}
	$wdr_attributes = array();
	foreach ( $wdr_item['attributes'] as $wdr_label => $wdr_values ) {
		$wdr_attribute = new WC_Product_Attribute();
		$wdr_attribute->set_name( $wdr_label );
		$wdr_attribute->set_options( $wdr_values );
		$wdr_attribute->set_visible( true );
		$wdr_attributes[] = $wdr_attribute;
	}
	$wdr_product->set_attributes( $wdr_attributes );
	$wdr_product->save();
}

/* Demo-only helper: a start link and a visible "fictional data" notice. Not part of the plugin. */
wp_mkdir_p( WPMU_PLUGIN_DIR );
file_put_contents(
	WPMU_PLUGIN_DIR . '/wdr-demo-shop.php',
	<<<'PHP'
<?php
function wdr_demo_link( $slug ) {
	$product = get_page_by_path( $slug, OBJECT, 'product' );
	return $product ? admin_url( 'post.php?post=' . $product->ID . '&action=edit#wdr-review' ) : admin_url( 'edit.php?post_type=product' );
}
add_action( 'template_redirect', function () {
	if ( isset( $_GET['wdr_demo'] ) ) {
		wp_safe_redirect( wdr_demo_link( 'linen-apron' ) );
		exit;
	}
} );
// The description editor grows after load, so repeat the jump to the review box once it has settled.
add_action( 'admin_footer-post.php', function () {
	echo "<script>if ( location.hash === '#wdr-review' ) { window.addEventListener( 'load', () => setTimeout( () => document.getElementById( 'wdr-review' )?.scrollIntoView(), 900 ) ); }</script>";
} );
add_action( 'admin_notices', function () {
	$screen = get_current_screen();
	if ( ! $screen || 'product' !== $screen->id ) {
		return;
	}
	printf(
		'<div class="notice notice-info"><p><strong>Demo, fictional data.</strong> Try the <a href="%s">apron</a>, the <a href="%s">mug</a>, or a <a href="%s">product with missing data</a>.</p></div>',
		esc_url( wdr_demo_link( 'linen-apron' ) ),
		esc_url( wdr_demo_link( 'stoneware-mug' ) ),
		esc_url( wdr_demo_link( 'desk-tray' ) )
	);
} );
PHP
);

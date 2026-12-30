<?php
/** Classic product editor integration. */
defined( 'ABSPATH' ) || exit;

final class WDR_Admin {
	public static function register() {
		add_action( 'add_meta_boxes_product', array( self::class, 'box' ) );
		add_action( 'admin_enqueue_scripts', array( self::class, 'enqueue' ) );
	}

	public static function box() {
		add_meta_box( 'wdr-review', 'Description review', array( self::class, 'render' ), 'product', 'normal', 'high' );
	}

	public static function render( $post ) {
		printf( '<div id="wdr-app" data-product="%d"></div><noscript>Enable JavaScript to review descriptions.</noscript>', $post->ID );
	}

	public static function enqueue( $hook ) {
		global $post;
		if ( ! in_array( $hook, array( 'post.php', 'post-new.php' ), true ) || ! $post || 'product' !== $post->post_type || ! current_user_can( 'edit_post', $post->ID ) ) {
			return;
		}
		$new    = 'post-new.php' === $hook || 'auto-draft' === $post->post_status;
		$config = array(
			'root'      => rest_url(),
			'nonce'     => wp_create_nonce( 'wp_rest' ),
			'productId' => $post->ID,
			'isNew'     => $new,
			'state'     => $new ? null : WDR_REST::state( $post->ID ),
		);
		wp_enqueue_style( 'wdr-review', plugins_url( 'assets/review.css', WDR_FILE ), array(), WDR_VERSION );
		wp_enqueue_script( 'wdr-review', plugins_url( 'assets/review.js', WDR_FILE ), array(), WDR_VERSION, true );
		wp_add_inline_script( 'wdr-review', 'window.wdrConfig = ' . wp_json_encode( $config, JSON_HEX_TAG | JSON_HEX_AMP | JSON_HEX_APOS | JSON_HEX_QUOT ) . ';', 'before' );
	}
}

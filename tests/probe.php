<?php
/** Installed in the disposable test site only. All calls require a real administrator session. */
add_action( 'rest_api_init', static function () {
	register_rest_route( 'wdr-test/v1', '/probe', array(
		'methods'             => 'POST',
		'permission_callback' => static function () {
			return current_user_can( 'manage_options' );
		},
		'callback'            => static function ( $request ) {
			global $wpdb, $wp_version;
			$ids = array( 'edge' => (int) get_option( 'wdr_fixture_id' ), 'post' => (int) get_posts( array( 'numberposts' => 1 ) )[0]->ID );
			foreach ( array( 'linen-apron', 'stoneware-mug', 'desk-tray' ) as $slug ) {
				$ids[ $slug ] = get_page_by_path( $slug, OBJECT, 'product' )->ID;
			}
			$id = $ids[ $request['slug'] ?? 'stoneware-mug' ];
			if ( isset( $request['edit'] ) ) {
				wp_update_post( wp_slash( array( 'ID' => $id, 'post_content' => $request['edit'] ) ) );
			}
			if ( $request['uninstall'] ) {
				require_once ABSPATH . 'wp-admin/includes/plugin.php';
				$file = 'woo-description-review/woo-description-review.php';
				deactivate_plugins( $file );
				uninstall_plugin( $file );
			}
			return array(
				'wp'       => $wp_version,
				'woo'      => WC_VERSION,
				'ids'      => $ids,
				'content'  => $wpdb->get_var( $wpdb->prepare( "SELECT post_content FROM $wpdb->posts WHERE ID = %d", $id ) ),
				'meta'     => $wpdb->get_col( $wpdb->prepare( "SELECT meta_key FROM $wpdb->postmeta WHERE meta_key LIKE %s", $wpdb->esc_like( '_wdr_' ) . '%' ) ),
				'price'    => get_post_meta( $id, '_regular_price', true ),
			);
		},
	) );
} );

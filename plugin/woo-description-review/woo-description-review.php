<?php
/**
 * Plugin Name: Description Review for WooCommerce
 * Description: Draft and review product descriptions before publishing changes.
 * Version: 0.1.0
 * Requires Plugins: woocommerce
 * Requires PHP: 7.4
 * License: GPL-2.0-or-later
 * Text Domain: woo-description-review
 */

defined( 'ABSPATH' ) || exit;

define( 'WDR_FILE', __FILE__ );
define( 'WDR_VERSION', '0.1.0' );
defined( 'WDR_OPENAI_MODEL' ) || define( 'WDR_OPENAI_MODEL', 'gpt-6-luna' );
defined( 'WDR_OPENAI_ENDPOINT' ) || define( 'WDR_OPENAI_ENDPOINT', 'https://api.openai.com/v1/responses' );
defined( 'WDR_OPENAI_TIMEOUT' ) || define( 'WDR_OPENAI_TIMEOUT', 30 );

add_action(
	'before_woocommerce_init',
	static function () {
		if ( class_exists( '\Automattic\WooCommerce\Utilities\FeaturesUtil' ) ) {
			\Automattic\WooCommerce\Utilities\FeaturesUtil::declare_compatibility( 'custom_order_tables', WDR_FILE, true );
		}
	}
);

add_action(
	'plugins_loaded',
	static function () {
		if ( ! class_exists( 'WooCommerce' ) ) {
			return;
		}
		foreach ( array( 'text', 'facts', 'writer', 'store', 'rest', 'admin' ) as $component ) {
			require_once __DIR__ . '/includes/class-wdr-' . $component . '.php';
		}
		add_action( 'rest_api_init', array( 'WDR_REST', 'register' ) );
		if ( is_admin() ) {
			WDR_Admin::register();
		}
	}
);

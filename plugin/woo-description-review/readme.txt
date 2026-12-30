=== Description Review for WooCommerce ===
Tags: woocommerce, product descriptions, review
Requires PHP: 7.4
Requires Plugins: woocommerce
Tested up to: 7.2
Stable tag: 0.1.0
License: GPL-2.0-or-later
License URI: https://www.gnu.org/licenses/old-licenses/gpl-2.0.html

Review a draft next to your product description, edit it, accept it or swap back to the previous version.

== Description ==

Open a saved product in the classic product editor. Add a category or attribute, update the product, then use Description review. Generate, revise and edit drafts without changing the store. Leave a blank line between paragraphs or start a line with "- " for a bullet.

Accept updates the product description immediately. Restore swaps it with the one saved previous version, including any intervening manual edits. Each new acceptance replaces the previous snapshot. Uninstall removes review data and keeps product descriptions.

Demo mode runs locally. It rebuilds drafts from product facts using fixed templates for shorter, longer, bullet points and plainer. Check the draft for accuracy, including any price that might change. Quantity warnings are a limited check, not a guarantee.

== Installation ==

1. Install and activate WooCommerce.
2. Install and activate this plugin. No account or key is needed for demo mode.
3. Optional: set WDR_OPENAI_API_KEY in wp-config.php or the server environment. WDR_OPENAI_MODEL defaults to gpt-6-luna and WDR_OPENAI_TIMEOUT to 30 seconds. Only override WDR_OPENAI_ENDPOINT for a trusted test server with a test key.

== External services ==

With a key configured, Generate sends the product name, price, categories and attributes to the OpenAI Responses API. Revise also sends the draft and instruction. These requests may incur API charges. Storage of responses is disabled with store=false. OpenAI's data policies still apply. Manual edits, acceptance and restoration do not call OpenAI.

Service: https://api.openai.com/v1/responses
Terms: https://openai.com/policies/services-agreement/
Privacy: https://openai.com/policies/privacy-policy/

== Changelog ==

= 0.1.0 =
* Initial release.

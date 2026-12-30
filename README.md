# Description Review for WooCommerce

Shop owners want better product texts but do not want an AI to change their store unseen. This plugin drafts a description from the product data, shows it next to the current one, and publishes only when a person accepts it.

![A paper description waits under a stamp while a shopkeeper holds the rope](docs/opening.png)

**[Try it in your browser](https://kemalg-u.github.io/woo-description-review/)** · [Open the live shop admin](https://playground.wordpress.net/?blueprint-url=https://kemalg-u.github.io/woo-description-review/blueprint.json) (real WordPress and WooCommerce in WordPress Playground, no sign-up)

![The review box on the product screen: current text on the left, draft on the right](docs/screenshot.png)

Portfolio demo with fictional products. No AI model is connected in the demo: drafts are built from the product data by fixed rules, and the screen says so.

## What it shows

- **Nothing changes until you accept.** Drafts are stored apart from the product. Shoppers keep seeing the current text.
- **Edit or ask for a change.** Type into the draft, or use Shorter, Longer, Bullet points and Plainer. Free-form requests need a connected model.
- **One click back.** The old description is kept exactly as it was, including its HTML. Restoring swaps the two texts, so neither is lost.
- **Numbers are checked.** A number that is not in the product data gets a warning before you publish.
- **Problems are said plainly.** Missing product data, a rejected API key, a rate limit, a timeout, or a description that someone else changed meanwhile. In each case the live text stays as it was.

The first link is a four-step tour: five shoppers have questions, you generate a description, a mistake is slipped in and caught, and you publish. After that you can try the bad days (no data, a wrong number, a colleague editing the same product) or check a description of your own. It replays answers recorded from a real run of the plugin, so it opens at once. The second link runs the plugin itself.

## Install

Download the [plugin zip](https://kemalg-u.github.io/woo-description-review/woo-description-review.zip), then upload it under Plugins > Add New. It needs WooCommerce and PHP 7.4 or newer, and works on the classic product screen.

To connect OpenAI, add the key to `wp-config.php` on the server:

```php
define( 'WDR_OPENAI_API_KEY', 'your key' );
// Optional: define( 'WDR_OPENAI_MODEL', 'model name' );
```

The key stays on the server. It is not saved in the database and not sent to the browser. With a key set, product name, price, categories, attributes and the draft are sent to OpenAI when someone presses a button.

## Run and test

Node.js 22 or newer. PHP and MySQL are not needed. Set `SHOP_MINUTES=10` to make the shop close by itself.

```sh
npm ci
npm run shop   # shop at http://127.0.0.1:9400, user admin, password password
npm test
```

The tests start WordPress 7.2 with WooCommerce 11.4.2 and use the plugin over HTTP. They cover permissions, missing nonces, HTML and scripts in product names, very long text, outdated drafts, exact restore and uninstall.

**The OpenAI path is tested against a fake local server only.** No real key was used and no real model output was judged. The fake server returns success, 401, 429, 500, a timeout, broken JSON, empty, incomplete and refused answers.

## Known limits

- The number check compares digits. It does not catch a wrong claim made in words.
- One previous version is kept, not a full history. The change does not create a WordPress revision.
- Drafts are in English, and the review box is not translated.
- One product at a time, long description only. Variations are not read.
- Tested on the versions above, not with page builders or multilingual plugins.

## What a real project would add

Your brand voice and examples in the instructions, a settings screen, bulk drafting with a review queue, short descriptions and SEO fields, a cost limit, and a test with your theme and plugins.

## License

GPL-2.0-or-later. The demo page uses [Instrument Sans](https://github.com/Instrument/instrument-sans) and [Instrument Serif](https://github.com/Instrument/instrument-serif) (SIL OFL 1.1). The stamp scene is an AI-generated illustration, directed and cut into layers by hand. Not affiliated with WooCommerce or OpenAI.

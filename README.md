# Usage Pace

A better usage meter for Paseo: remaining-usage bars for every provider with a pace marker, a countdown to renewal and a full usage screen.

<img src="assets/usage-pace-screen.png" width="720" alt="Usage Pace full screen">

## What is different

- Claude, Codex, OpenRouter, Antigravity, OpenCode Go and every other provider that Paseo can read, in one place. Active tools that report no limit are listed as such, never with made-up numbers.
- The bar shows the remaining usage and empties as you use the limit. Without data there is no bar, only the reason.
- The pace marker shows where you should be with an even consumption up to the reset. The color follows your pace: green with margin, yellow close to the marker, red below it.
- The time to the renewal is shown next to the bar. Tap it to see the exact reset time.
- Pin as many limits and balances as you like, one line each. Right-click a line in the sidebar (long press on a phone), or tap a limit in the page, to add or remove them. Right-click a limit to show only that one, then bring the others back. The pill above each chat shows the pinned limit of the tool running that chat.
- If one provider does not answer, the others stay visible and that one keeps its last reading with its time. If usage reading is turned off in Paseo, the page says so and turns it back on with one button.

<img src="assets/usage-pace-footer.png" width="312" alt="Three pinned limits in the sidebar"> <img src="assets/usage-pace-menu.png" width="420" alt="Menu to pin limits">

## Install

```bash
paseo plugin install github:themattvision/paseo-usage-pace
```

## Languages

English, Italian, Spanish, French, German, Portuguese, Japanese, Simplified Chinese, Korean, Russian, Dutch, Polish and Turkish. When Paseo has no translation for the language of the device (Italian, German, Dutch, Polish, Turkish) and is therefore in English, the plugin uses the language of the device. The translations have not been reviewed by native speakers.

## How it works

The plugin reads the usage data that Paseo already collects for each provider, through the Paseo SDK or, on older versions, by running `paseo usage ls --json`. It adds two sources that Paseo does not have.

- OpenRouter. It finds the OpenRouter keys already configured in your Paseo providers or in OpenCode and asks `openrouter.ai` for the limit, the credit and the spending of each key. The key is sent only to OpenRouter.
- Codex started with a custom command. It runs that same command as `app-server`, asks it for the limits and closes it.

The last reading and the limits you pin are saved in `~/.paseo/plugin-data/usage-pace` on the computer that runs the daemon, without e-mail addresses or keys.

## License

MIT. See [LICENSE](LICENSE).

# Usage Pace

Usage Pace shows how much of each AI provider usage limit you have left, and whether you are using it faster or slower than an even pace until the reset.

## How it works

Paseo already collects usage data for each provider, and Usage Pace reads the same data. It adds two sources that Paseo does not have.

- OpenRouter: it finds the OpenRouter keys already configured in your Paseo providers or in OpenCode and asks openrouter.ai for the limit, the credit and the spending of each key. The key is sent only to OpenRouter.
- Codex started with a custom command: it runs that same command as `app-server`, asks it for the limits and closes it.

It reuses the last reading for 30 seconds. If one provider fails, that one keeps its last good numbers with their time and the others stay visible.

On the computer that runs the daemon it writes two files in `~/.paseo/plugin-data/usage-pace`: `last.json` with the last reading, without e-mail addresses or keys, and `config.json` with the limits you pin. A choice saved by the first version in `ritmo-consumo` is copied there once.

## What it shows

- Claude, Codex, OpenRouter, Antigravity, OpenCode Go and every other provider that Paseo can read. Profiles that share an account are counted once. Active tools that report no limit are listed as such.
- A bar for each usage window. The bar starts full and empties as you use the limit. The filled part is what remains.
- A pace marker: a thin line on the bar. It marks where the remaining usage would be if you used the limit at an even pace until the reset.
- The time until the reset, and the exact reset time when you tap the line.
- A full screen with every provider and every usage window, each with its own bar, pace marker and reset countdown.
- Balances, such as OpenRouter credit or Codex credits, as amounts.
- A line at the bottom of the sidebar for each limit or balance you pin, with its remaining amount and the time until the reset. Pin as many as you like with a right-click on the line, a long press on a phone, or a tap on a limit in the page. A right-click on a limit shows only that one until you bring the others back. The pill above each chat shows the pinned limit of the tool running that chat, or the first one.
- A refresh button for everything and one for each provider.
- When usage reading is turned off in Paseo, a message and a button that turns it back on. This changes the Paseo setting `daemon.usage.enabled` and needs no restart.

Colors: the bar follows your pace. It is green until you pass the marker, shades towards yellow as you go over it and turns red when you are well over it, with the missing part shown faded. Without data there is no bar and no color. The whole composer pill is filled with an animated pastel mesh gradient of that color; if the app does not allow it, the gradient stays in the icon.

## Languages

English, Italian, Spanish, French, German, Portuguese, Japanese, Simplified Chinese, Korean, Russian, Dutch, Polish and Turkish. When Paseo is in English because it has no translation for the language of the device, the plugin uses the language of the device.

## Requirements

- Paseo 0.18.2 or later.
- On versions of Paseo without usage data in the SDK, the `paseo` command with the `usage ls` subcommand. The plugin finds the one bundled with the desktop app on macOS, Windows and Linux, or the one on the PATH, in `~/.local/bin`, `/opt/homebrew/bin` or `/usr/local/bin`.
- The built-in usage line in the sidebar shows the same information. To avoid two lines, turn off "Summary in sidebar" in Settings > Usage.

## Known limits

- The translations have not been reviewed by native speakers.
- A tool that does not report a limit, such as OpenCode without OpenCode Go, has no number.
- Antigravity is read only when you ask, because its reading starts the Antigravity command.

## How it differs from the built-in meter

- The built-in meter shows the percentage used, which rises. It does not show whether you are ahead or behind the pace.
- Usage Pace shows the remaining usage, which falls, with a pace marker that shows whether you are ahead or behind an even pace.
- Usage Pace shows the time until the reset next to the bar.
- Usage Pace shows all providers in one place.

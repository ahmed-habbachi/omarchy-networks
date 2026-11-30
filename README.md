# Network + VPN for Omarchy

Omarchy's own **Network** panel (Wi-Fi, band, DNS, captive portal, QR, speed test), unchanged, with a **VPN** section added between DNS and Wi-Fi. Every tunnel gets its own switch, and switching one never touches another, so split-tunnel VPNs run side by side.

This is a branch of [omarchy-networks](https://github.com/vleeuwenmenno/omarchy-networks): the stock panel from `/usr/share/omarchy/shell/plugins/panels/network/`, plus that plugin's VPN code.

## What the VPN section does

- **NetBird**: connect and disconnect, switch **profiles** (say netbird.io and a self-hosted server; a connected tunnel reconnects on the new one, one that is off stays off), pick an **exit node**, browse **peers** and copy their addresses.
- **Tailscale**: connect, exit node, peers, and a one-click fix when your user is not yet Tailscale's operator.
- **Mullvad**: connect, every country and city with search and favourites, lockdown mode, local network access, connect-on-startup.
- **NetworkManager VPNs** (WireGuard, OpenVPN, …) and **wg-quick** interfaces: one switch each.
- It warns when two tunnels both claim all your traffic.
- **Bar icon**: the stock icon, plus a dot while any VPN is up. The tooltip names the tunnels.

NetBird, Tailscale and Mullvad each show their switch, with everything else folded into one dropdown, so several VPNs fit at once. On a machine without any VPN tools the section is hidden, and the panel looks like the stock one.

## Install

`omarchy plugin add` only installs a repository's default branch, so clone this one by hand and enable it:

```bash
git clone -b feat/stock-network-vpn https://github.com/ahmed-habbachi/omarchy-networks.git \
  ~/.config/omarchy/plugins/io.github.ahmed-habbachi.network-vpn
omarchy plugin enable io.github.ahmed-habbachi.network-vpn
```

It is a clone of the built-in Network widget (`clonedFrom: omarchy.network`), so enabling it takes the stock widget's place on the bar and its keybind. `omarchy plugin disable io.github.ahmed-habbachi.network-vpn` puts the stock one back. Update with `git -C ~/.config/omarchy/plugins/io.github.ahmed-habbachi.network-vpn pull`, then `omarchy restart shell`.

## Keys

The stock ones, with the VPN rows in the `j` / `k` path between DNS and Wi-Fi:

| Key | Does |
|-----|------|
| `j` / `k`, arrows | move the cursor (header, band, DNS, VPN, Wi-Fi) |
| `h` / `l` | move within header actions, band and DNS pills |
| `Enter` | act on the row: a switch, a dropdown, a profile, copy a value |
| `w` | turn Wi-Fi on or off |
| `r` | refresh Wi-Fi and VPNs |
| `Esc` | close |

## Requirements

Omarchy (4.5 or later) with its Quickshell shell, NetworkManager and `iproute2`. Optional, per VPN: [`netbird`](https://netbird.io), [`tailscale`](https://tailscale.com), [`mullvad`](https://mullvad.net), and `wg-quick` for WireGuard interfaces NetworkManager does not manage.

## Permissions

Like every Omarchy plugin it runs unsandboxed inside the shell. These ask for your password through `pkexec`, and only when you click them: turning a wg-quick interface on or off, and letting your user control Tailscale (`tailscale set --operator`). Every interface name, profile id and location code is validated before it reaches a command.

## Keeping up with Omarchy

`Panel.qml` and `Model.js` are copies of the stock files. Every change to the stock `Panel.qml` carries a `VPN:` comment. To take a newer Omarchy panel:

```bash
cp /usr/share/omarchy/shell/plugins/panels/network/{Panel.qml,Model.js} /tmp/
git diff --no-index /tmp/Panel.qml Panel.qml   # the VPN: hunks to carry over
```

## Development

```bash
make test       # model tests, no shell needed
make lint       # qmllint
make validate   # Omarchy's plugin schema
```

The VPN logic lives in `model/*.js` (pure, tested), `NetworksController.qml` runs the commands, and `sections/VpnBlock.qml` stacks one section per backend.

## License

[MIT](LICENSE). The stock panel is from [Omarchy](https://github.com/basecamp/omarchy), also MIT.

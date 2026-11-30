# Network + VPN for Omarchy

Omarchy's own **Network** panel (Wi-Fi, band, DNS, captive portal, QR, speed test), unchanged, with a **VPN** section added between DNS and Wi-Fi. Every tunnel gets its own switch, and switching one never touches another, so split-tunnel VPNs run side by side.

<p align="center">
  <img src="preview.png" alt="The panel: Ethernet stats, DNS, the VPN section with NetBird and two NetworkManager tunnels, and Wi-Fi networks" width="360">
</p>

> Addresses and network names are blurred in the screenshot.

## History

This started as a fork of [omarchy-networks](https://github.com/vleeuwenmenno/omarchy-networks) by Menno van Leeuwen, a standalone Networks panel, to add NetBird profile switching. It then changed course: instead of a panel of its own, it takes Omarchy's stock Network plugin (`/usr/share/omarchy/shell/plugins/panels/network/`) and merges that fork's VPN code into it, with new features on top (a login that never freezes the panel, pick-one lists for profiles and exit nodes, folding). It has diverged from the original and is maintained on its own; it is not meant to be merged back.

## What the VPN section does

- **NetBird**: connect and disconnect, **profiles**, **exit nodes**, **peers** (copy an address with a click), and a login that never freezes the panel (below).
- **Tailscale**: connect, exit nodes, peers, and a one-click fix when your user is not yet Tailscale's operator.
- **Mullvad**: connect, every country and city with search and favourites, lockdown mode, local network access, connect-on-startup.
- **NetworkManager VPNs** (WireGuard, OpenVPN, …) and **wg-quick** interfaces: one switch each.
- It warns when two tunnels both claim all your traffic.
- **Bar icon**: the stock icon, plus a dot while any VPN is up. The tooltip names the tunnels.

### Layout

Each kind of VPN is its own group, divided by a faint rule with its name under it (Tailscale, Mullvad, VPN connections), so the rows of one never run into the next. NetBird, Tailscale and Mullvad show just their switch; everything else sits in one dropdown under it ("NetBird options"), drawn a step in from the left. Inside it, **Profile**, **Exit node**, **Details** and **Peers** are dropdowns of their own, each naming what is in use, so the panel stays short until you open one. On a machine without any VPN tools the section is hidden, and the panel looks like the stock one.

### Profiles and exit nodes

Both are pick-one lists: the one in use has a checkmark, and there is no switch, so the only switch in sight is the one that connects.

- **Profile** (NetBird): pick another account, say netbird.io and a self-hosted server. A connected tunnel reconnects on the new profile, and logs in if it has to; one that is off stays off and uses it on the next connect.
- **Exit node** (NetBird and Tailscale): pick a peer to send all your traffic through, or **None** to send only the VPN's own traffic. Picking the node already in use keeps it; only None clears it. Long lists put the rest under "More exit nodes".

### Logging in to NetBird

`netbird up` waits until a login is finished. Switching NetBird on (or onto another profile) while logged out opens the login page in your browser, and the panel shows the link while it waits:

- **Login link**: click to copy it, and paste it into the right browser space or profile. A browser with several spaces (Zen, for one) opens links in whichever is active, and no program can choose the space for it.
- **Open login page**: open it again, once the right space is active.
- **Cancel login**, or the switch: stop waiting and take NetBird back down.

Nothing else waits on it: other tunnels, Wi-Fi and DNS keep working, and an unfinished login gives up by itself after three minutes.

## Install

```bash
omarchy plugin add https://github.com/ahmed-habbachi/omarchy-networks-plus.git --enable
```

It is a plugin of its own, not a clone of the built-in Network widget, so the two can sit side by side. To use this one instead, take the stock widget off the bar:

```bash
omarchy plugin disable omarchy.network
```

`SUPER + CTRL + N` still opens the stock panel. To have it open this one, add to `~/.config/hypr/bindings.lua`:

```lua
hl.unbind("SUPER + CTRL + N")
o.bind("SUPER + CTRL + N", "Network", { panel = "ahmed-habbachi.networks-plus" })
```

Update with `omarchy plugin update`, then `omarchy restart shell` to load the new code.

## Remove

```bash
omarchy plugin remove ahmed-habbachi.networks-plus
omarchy plugin enable omarchy.network            # optional: the stock widget back on the bar
rm -f ~/.local/state/omarchy/network-vpn.json   # optional: forget Mullvad favourites
```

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

`Panel.qml` and `Model.js` are copies of the stock network panel, and `cards/` holds copies of the stock Wi-Fi QR and speed-test cards (`omarchy.wifiqr`, `omarchy.speedtest`), which the panel opens itself. Every change to the stock `Panel.qml` carries a `VPN:` or `STANDALONE:` comment. To take a newer Omarchy panel:

```bash
cp /usr/share/omarchy/shell/plugins/panels/network/{Panel.qml,Model.js} /tmp/
git diff --no-index /tmp/Panel.qml Panel.qml   # the VPN: and STANDALONE: hunks to carry over
```

## Development

```bash
make test       # model tests, no shell needed
make lint       # qmllint
make validate   # Omarchy's plugin schema
```

The VPN logic lives in `model/*.js` (pure, tested), `NetworksController.qml` runs the commands, and `sections/VpnBlock.qml` stacks one section per backend.

## License

[MIT](LICENSE). The VPN code comes from [omarchy-networks](https://github.com/vleeuwenmenno/omarchy-networks) by Menno van Leeuwen and the stock panel from [Omarchy](https://github.com/basecamp/omarchy), both MIT.

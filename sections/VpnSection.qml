import QtQuick

// NetworkManager and wg-quick tunnels: everything except the mesh VPNs and
// Mullvad, which have their own sections. Each switch is
// independent: split-tunnel VPNs are meant to run side by side.
SectionBase {
  id: root

  required property var vpn

  readonly property var tunnels: vpn.view.filter(function(t) { return t.kind !== "mesh" && t.backend !== "mullvad" })

  // Warnings, errors and the empty state are shown once, by the VPN block.
  items: tunnels.map(function(t) {
    return {
      type: "toggle", action: "toggle", tunnel: t,
      glyph: theme.glyphs[t.kind] || theme.glyphs.vpn,
      title: t.label, detail: t.detail,
      checked: t.up || t.connecting, busy: t.connecting
    }
  })

  onItemActivated: function(item) {
    if (item.action === "toggle") vpn.toggle(item.tunnel)
  }
}

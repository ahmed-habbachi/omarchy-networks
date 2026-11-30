import QtQuick
import QtQuick.Controls
import qs.Commons
import qs.Commons as Commons
import qs.Ui

// The VPN part of the panel, between DNS and Wi-Fi: every tunnel on the
// machine, each with its own switch. NetBird, Tailscale and Mullvad fold their
// extras (profiles, exit nodes, peers, locations) into one dropdown each.
//
// The panel sees one list: `rowCount` rows for the keyboard cursor, numbered
// across all four sections in the order they are drawn. Messages that concern
// every tunnel (errors, a full-tunnel conflict) are shown here once.
Column {
  id: root

  required property QtObject bar
  required property var vpn
  required property var store
  property bool panelOpen: false
  property int cursor: 0
  property bool cursorActive: false
  // Past this, the list scrolls instead of pushing Wi-Fi off the screen.
  property real maxListHeight: Style.space(300)

  signal cursorRequested(int ordinal)
  signal closeRequested()

  spacing: Style.space(10)

  // Something worth a section: a tunnel, or an error from the last command.
  readonly property bool hasContent: vpn.view.length > 0 || vpn.lastError !== ""

  // Open dropdowns, key -> true. Everything starts folded.
  property var expanded: ({})

  function toggleGroup(key) {
    var next = {}
    for (var k in expanded) next[k] = expanded[k]
    if (next[key]) delete next[key]
    else next[key] = true
    expanded = next
  }

  readonly property var sectionList: [netbird, tailscale, mullvad, others]
  readonly property int rowCount: netbird.rowCount + tailscale.rowCount + mullvad.rowCount + others.rowCount
  readonly property bool editing: netbird.editing || tailscale.editing || mullvad.editing || others.editing

  function offsetOf(section) {
    var off = 0
    for (var i = 0; i < sectionList.length; i++) {
      if (sectionList[i] === section) return off
      off += sectionList[i].rowCount
    }
    return off
  }

  function sectionAt(ordinal) {
    var off = 0
    for (var i = 0; i < sectionList.length; i++) {
      var s = sectionList[i]
      if (ordinal < off + s.rowCount) return s
      off += s.rowCount
    }
    return null
  }

  function activateCursor() {
    var s = sectionAt(cursor)
    if (s) s.activateCursor()
  }

  // Keep the keyboard row inside the scrolled list.
  function ensureVisible() {
    var s = sectionAt(cursor)
    if (!s || !cursorActive) return
    var g = s.cursorGeometry()
    if (!g) return
    var top = s.y + g.y
    var bottom = top + g.h
    if (top < flick.contentY) flick.contentY = top
    else if (bottom > flick.contentY + flick.height) flick.contentY = bottom - flick.height
  }
  // Also on entering the list (the row may be scrolled away) and when a
  // dropdown opens or closes and moves the rows.
  onCursorChanged: Qt.callLater(ensureVisible)
  onCursorActiveChanged: Qt.callLater(ensureVisible)
  onRowCountChanged: Qt.callLater(ensureVisible)

  readonly property QtObject theme: QtObject {
    readonly property color foreground: root.bar ? root.bar.foreground : Commons.Color.foreground
    readonly property color urgent: root.bar ? root.bar.urgent : Commons.Color.urgent
    readonly property color background: Commons.Color.popups.background
    readonly property color dim: Qt.darker(foreground, 1.55)
    readonly property string fontFamily: root.bar ? root.bar.fontFamily : Style.font.family
    readonly property color hoverFill: root.bar ? Style.hoverFillFor(root.bar.foreground, Commons.Color.accent) : "transparent"
    readonly property color selectedFill: root.bar ? Style.selectedFillFor(root.bar.foreground, Commons.Color.accent) : "transparent"
    // Nerd Font glyphs.
    readonly property var glyphs: ({
      wireguard: "\uf023",
      vpn: "\uf023",
      mesh: "\uf0e8",
      mullvad: "\uf132",
      exit: "\uf0ac",
      gear: "\uf013",
      user: "\uf007",
      close: "\uf00d"
    })
  }

  PanelSectionHeader {
    text: root.vpn.upCount > 0 ? "VPN · " + root.vpn.upCount + " on" : "VPN"
    foreground: root.theme.foreground
    fontFamily: root.theme.fontFamily
  }

  Repeater {
    model: [
      { text: root.vpn.lastError, urgent: true },
      { text: root.vpn.warning, urgent: true },
      { text: root.vpn.note, urgent: false }
    ].filter(function(m) { return m.text !== "" })

    Text {
      required property var modelData
      width: root.width
      textFormat: Text.PlainText
      wrapMode: Text.Wrap
      text: modelData.text
      color: modelData.urgent ? root.theme.urgent : root.theme.dim
      font.family: root.theme.fontFamily
      font.pixelSize: Style.font.bodySmall
    }
  }

  Flickable {
    id: flick
    width: parent.width
    height: Math.min(contentHeight, root.maxListHeight)
    contentWidth: width
    contentHeight: sections.implicitHeight
    clip: true
    boundsBehavior: Flickable.StopAtBounds
    flickableDirection: Flickable.VerticalFlick
    interactive: contentHeight > height
    ScrollBar.vertical: ScrollBar { policy: ScrollBar.AsNeeded }

    Column {
      id: sections
      width: flick.width
      spacing: Style.space(2)

      MeshSection {
        id: netbird
        width: parent.width
        backend: "netbird"
        theme: root.theme
        vpn: root.vpn
        panelOpen: root.panelOpen
        expanded: root.expanded
        cursor: root.cursor - root.offsetOf(netbird)
        cursorActive: root.cursorActive && cursor >= 0 && cursor < rowCount
        onGroupToggled: function(key) { root.toggleGroup(key) }
        onCursorRequested: function(o) { root.cursorRequested(root.offsetOf(netbird) + o) }
        onCloseRequested: root.closeRequested()
      }

      TypeDivider {
        label: "Tailscale"
        shown: tailscale.rowCount > 0 && netbird.rowCount > 0
      }

      MeshSection {
        id: tailscale
        width: parent.width
        backend: "tailscale"
        theme: root.theme
        vpn: root.vpn
        panelOpen: root.panelOpen
        expanded: root.expanded
        cursor: root.cursor - root.offsetOf(tailscale)
        cursorActive: root.cursorActive && cursor >= 0 && cursor < rowCount
        onGroupToggled: function(key) { root.toggleGroup(key) }
        onCursorRequested: function(o) { root.cursorRequested(root.offsetOf(tailscale) + o) }
        onCloseRequested: root.closeRequested()
      }

      TypeDivider {
        label: "Mullvad"
        shown: mullvad.rowCount > 0 && (netbird.rowCount > 0 || tailscale.rowCount > 0)
      }

      MullvadSection {
        id: mullvad
        width: parent.width
        theme: root.theme
        vpn: root.vpn
        store: root.store
        panelOpen: root.panelOpen
        expanded: root.expanded
        cursor: root.cursor - root.offsetOf(mullvad)
        cursorActive: root.cursorActive && cursor >= 0 && cursor < rowCount
        onGroupToggled: function(key) { root.toggleGroup(key) }
        onCursorRequested: function(o) { root.cursorRequested(root.offsetOf(mullvad) + o) }
        onCloseRequested: root.closeRequested()
      }

      TypeDivider {
        label: root.othersLabel
        shown: others.rowCount > 0 && (netbird.rowCount > 0 || tailscale.rowCount > 0 || mullvad.rowCount > 0)
      }

      VpnSection {
        id: others
        width: parent.width
        theme: root.theme
        vpn: root.vpn
        panelOpen: root.panelOpen
        expanded: root.expanded
        cursor: root.cursor - root.offsetOf(others)
        cursorActive: root.cursorActive && cursor >= 0 && cursor < rowCount
        onGroupToggled: function(key) { root.toggleGroup(key) }
        onCursorRequested: function(o) { root.cursorRequested(root.offsetOf(others) + o) }
        onCloseRequested: root.closeRequested()
      }
    }
  }

  // NetworkManager reports OpenVPN, L2TP and the rest all as "vpn", so the
  // group is only named for WireGuard when that is all it holds.
  readonly property string othersLabel: {
    var t = others.tunnels
    var allWireGuard = t.length > 0 && t.every(function(x) { return x.kind === "wireguard" })
    return allWireGuard ? "WireGuard" : "VPN connections"
  }

  // A faint rule between kinds of VPN (NetBird, Tailscale, Mullvad, the
  // NetworkManager tunnels), drawn only when there is something on each side,
  // with the kind's name under it so an open dropdown above (NetBird's
  // profiles) cannot run into the rows below.
  component TypeDivider: Column {
    property bool shown: false
    property string label: ""
    visible: shown
    width: parent ? parent.width : 0
    height: shown ? implicitHeight : 0
    topPadding: Style.space(6)
    spacing: Style.space(6)

    PanelSeparator {
      foreground: root.theme.foreground
      strength: 0.08
    }

    PanelSectionHeader {
      visible: text !== ""
      text: parent.label
      foreground: root.theme.foreground
      fontFamily: root.theme.fontFamily
    }
  }
}

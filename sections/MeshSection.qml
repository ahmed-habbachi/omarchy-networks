import QtQuick
import Quickshell
import "../model/Tailscale.js" as Tailscale

// A mesh VPN with peers and exit nodes: NetBird and Tailscale. One section,
// two instances, told apart by `backend`. Shown as a switch plus one dropdown. What differs between them (a login
// page, the operator permission, a management server) shows up only when the
// tunnel carries it.
SectionBase {
  id: root

  required property var vpn
  required property string backend

  // Exit nodes shown before the rest fold into a dropdown, and peers shown
  // when the peer list is open.
  readonly property int shownExitNodes: 4
  readonly property int shownPeers: 12

  readonly property var tunnel: {
    var list = vpn.view.filter(function(t) { return t.backend === root.backend })
    return list.length > 0 ? list[0] : null
  }

  function peerValue(p) {
    var parts = [p.ip]
    if (p.connected) {
      if (p.connectionType !== "") parts.push(p.relayed ? "relay" : p.connectionType)
      if (p.latencyMs > 0) parts.push(p.latencyMs + " ms")
    } else {
      parts.push(p.status.toLowerCase())
    }
    return parts.join(" · ")
  }

  function exitItem(t, e) {
    return {
      type: "pick", action: "exit", tunnel: t, exitId: e.id,
      glyph: theme.glyphs.exit, title: e.label,
      detail: e.selected ? "Sending all traffic through this peer" : "",
      checked: e.selected, busy: e.pending === true
    }
  }

  // The first choice of the exit-node list: no exit node, only the mesh's own
  // traffic through the tunnel. Spins while the current one is being cleared.
  function noExitItem(t) {
    var exits = t.exitNodes || []
    // Clearing: the current node is on its way out and nothing is on its way in.
    var clearing = exits.some(function(e) { return e.pending === true && !e.selected && e.id === t.currentExit })
      && !exits.some(function(e) { return e.pending === true && e.selected })
    return {
      type: "pick", action: "noExit", tunnel: t, glyph: theme.glyphs.exit, title: "None",
      detail: t.currentExit === "" ? "Only " + t.label + " traffic goes through the tunnel" : "",
      checked: t.currentExit === "" && !clearing, busy: clearing
    }
  }

  function profileItem(t, p) {
    return {
      type: "pick", action: "profile", tunnel: t, profileId: p.id,
      glyph: theme.glyphs.user, title: p.name,
      detail: p.active ? (p.pending ? "Switching…" : (t.up ? "Connected with this profile" : "Used on next connect")) : "",
      checked: p.active, busy: p.pending === true
    }
  }

  // What the fold holds, in a few words: the profile in use, the exit node,
  // and how many peers answer.
  function foldSummary(t) {
    var parts = []
    var profiles = t.profiles || []
    if (profiles.length > 1) {
      var active = profiles.filter(function(p) { return p.active })[0]
      if (active) parts.push(active.name)
    }
    if (t.up) {
      var exit = (t.exitNodes || []).filter(function(e) { return e.selected })[0]
      if (exit) parts.push("via " + exit.label)
      if (t.peersTotal > 0) parts.push(t.peersConnected + "/" + t.peersTotal + " peers")
    }
    return parts.join(" · ")
  }

  // Everything past the switch: profiles, then (while up) the address, exit
  // nodes, details and peers.
  function bodyItems(t, prefix) {
    var out = []
    // NetBird profiles: one account at a time. Listed even while off, so the
    // next connection can be pointed at the right account first.
    var profiles = t.profiles || []
    // Folded like Details and Peers: one line naming the profile in use.
    if (profiles.length > 1) {
      var inUse = profiles.filter(function(p) { return p.active })[0]
      out.push({ type: "group", key: prefix + ".profiles", text: "Profile",
                 summary: inUse ? inUse.name : profiles.length + " profiles" })
      if (isOpen(prefix + ".profiles"))
        for (var p = 0; p < profiles.length; p++) out.push(atLevel(profileItem(t, profiles[p]), 2))
    }
    if (!t.up) return out

    if (t.ip !== "") out.push({ type: "info", label: "Address", value: t.ip, copy: t.ip })

    var exits = t.exitNodes || []
    // Folded like Profile: one line naming the node in use.
    if (exits.length > 0) {
      var via = exits.filter(function(e) { return e.selected })[0]
      out.push({ type: "group", key: prefix + ".exit", text: "Exit node", summary: via ? via.label : "None" })
      if (isOpen(prefix + ".exit")) {
        out.push(atLevel(noExitItem(t), 2))
        for (var i = 0; i < exits.length && i < shownExitNodes; i++) out.push(atLevel(exitItem(t, exits[i]), 2))
        if (exits.length > shownExitNodes) {
          out.push({ type: "group", key: prefix + ".exits", text: "More exit nodes", summary: (exits.length - shownExitNodes) + " more", level: 2 })
          if (isOpen(prefix + ".exits"))
            for (var j = shownExitNodes; j < exits.length; j++) out.push(atLevel(exitItem(t, exits[j]), 2))
        }
      }
    }

    // Folded: reference material.
    out.push({
      type: "group", key: prefix + ".details", text: "Details",
      summary: t.managementUrl !== "" ? (t.managementOk ? "management connected" : "management unreachable") : t.tailnet
    })
    if (isOpen(prefix + ".details")) {
      if (t.fqdn !== "") out.push({ type: "info", label: "Name", value: t.fqdn, copy: t.fqdn, level: 2 })
      if (t.tailnet) out.push({ type: "info", label: "Tailnet", value: t.tailnet, level: 2 })
      if (t.managementUrl !== "")
        out.push({ type: "info", label: "Management", value: t.managementUrl.replace(/^https?:\/\//, "").replace(/:443$/, ""), bad: !t.managementOk, level: 2 })
    }

    var peers = t.peers || []
    if (peers.length > 0) {
      out.push({ type: "group", key: prefix + ".peers", text: "Peers", summary: t.peersConnected + " of " + t.peersTotal + " connected" })
      if (isOpen(prefix + ".peers")) {
        for (var k = 0; k < peers.length && k < shownPeers; k++)
          out.push({ type: "info", label: peers[k].name, value: peerValue(peers[k]), copy: peers[k].ip, level: 2 })
        if (peers.length > shownPeers)
          out.push({ type: "text", text: (peers.length - shownPeers) + " more peers. Use `" + backend + " status` to list them all.", level: 2 })
      }
    }
    return out
  }

  // The switch and anything blocking it stay in view; the rest folds into one
  // dropdown so several VPNs fit in the panel at once. Errors are shown once,
  // by the VPN block, not by each section.
  items: {
    var out = []
    var t = tunnel
    if (!t) return out
    var prefix = "mesh." + backend

    out.push({
      type: "toggle", action: "toggle", tunnel: t, glyph: theme.glyphs.mesh,
      title: t.label, detail: t.detail,
      checked: t.up || t.connecting, busy: t.connecting
    })

    // NetBird waiting for a login: the page opened in the browser, but maybe
    // in the wrong space or profile. Offer the link to copy, a way to open it
    // again, and a way out; the panel never waits on it.
    if (t.loggingIn) {
      if (t.loginUrl !== "") {
        out.push({ type: "info", label: "Login link", value: t.loginUrl, copy: t.loginUrl })
        out.push({ type: "button", action: "openLogin", glyph: theme.glyphs.exit, title: "Open login page",
                   detail: "Or copy the link above into the right browser space" })
      }
      out.push({ type: "button", action: "cancelLogin", glyph: theme.glyphs.close, title: "Cancel login" })
    }

    // Logged out: switching on starts the login and opens it in the browser,
    // so there is nothing to warn about. Only offer the page when the daemon
    // already has one waiting.
    if (t.needsLogin && t.authUrl)
      out.push({ type: "button", action: "login", glyph: theme.glyphs.exit, title: "Open the login page" })
    // Tailscale refuses ordinary users until they are made its operator.
    if (backend === "tailscale" && Tailscale.needsOperator(vpn.lastError))
      out.push({ type: "button", action: "operator", glyph: theme.glyphs.gear, title: "Let this user control Tailscale",
                 detail: "Asks for your password once" })

    var body = bodyItems(t, prefix)
    if (body.length === 0) return out
    out.push({ type: "group", key: prefix, text: t.label + " options", summary: foldSummary(t) })
    if (!isOpen(prefix)) return out
    // Inside the fold: one step in, or two for rows in a nested dropdown.
    return out.concat(body.map(function(item) { return atLevel(item, Math.max(1, item.level || 0)) }))
  }

  onItemActivated: function(item) {
    var t = tunnel
    if (item.action === "toggle") {
      // Logged out: the switch cannot work, so send the user to log in.
      if (t && t.needsLogin && t.authUrl) Quickshell.execDetached(["xdg-open", t.authUrl])
      else vpn.toggle(item.tunnel)
    }
    else if (item.action === "exit") {
      // Picking the node already in use keeps it; only None clears it.
      if (item.exitId !== item.tunnel.currentExit) vpn.toggleExit(item.tunnel, item.exitId)
    }
    else if (item.action === "noExit") {
      if (item.tunnel.currentExit !== "") vpn.toggleExit(item.tunnel, item.tunnel.currentExit)
    }
    else if (item.action === "profile") vpn.switchProfile(item.tunnel, item.profileId)
    else if (item.action === "login" && t && t.authUrl) Quickshell.execDetached(["xdg-open", t.authUrl])
    else if (item.action === "openLogin" && t && t.loginUrl) Quickshell.execDetached(["xdg-open", t.loginUrl])
    else if (item.action === "cancelLogin") vpn.cancelLogin("")
    else if (item.action === "operator") vpn.runAction(Tailscale.operatorCommand(Quickshell.env("USER")))
  }
}

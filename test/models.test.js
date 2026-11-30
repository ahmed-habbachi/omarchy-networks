const test = require("node:test")
const strict = require("node:assert/strict")
// vm-sandbox arrays have a different prototype; compare structure via JSON.
const assert = { equal: strict.equal, deepEqual: (a, b) => strict.equal(JSON.stringify(a), JSON.stringify(b)) }
const { load } = require("./harness")

const Shared = load("Shared.js")
const NM = load("NetworkManager.js")
const NetBird = load("NetBird.js")
const Mullvad = load("Mullvad.js")
const WG = load("WireGuard.js")

const NMCLI = [
  "Wired connection 1:cccc3333:802-3-ethernet:enp5s0:activated:/run/NetworkManager/system-connections/Wired connection 1.nmconnection",
  "office:aaaa1111:wireguard:wg-office:activated:/etc/NetworkManager/system-connections/a.nmconnection",
  "lo:0117:loopback:lo:activated:/run/NetworkManager/system-connections/lo.nmconnection",
  "wt0:c136:wireguard:wt0:activated:/run/NetworkManager/system-connections/wt0.nmconnection",
  "travel:bbbb2222:wireguard:::/etc/NetworkManager/system-connections/b.nmconnection",
  "corp\\: vpn:77aa:vpn:tun0:activating:/etc/NetworkManager/system-connections/c.nmconnection",
].join("\n")

test("splitTerse unescapes colons", () => {
  assert.deepEqual(Shared.splitTerse("a\\:b:c"), ["a:b", "c"])
})

test("NM lists only wireguard/vpn profiles, skips volatile /run ones", () => {
  const t = NM.parseProfiles(NMCLI)
  assert.deepEqual(t.map((x) => x.label), ["office", "travel", "corp: vpn"])
  assert.equal(t[0].up, true)
  assert.equal(t[0].device, "wg-office")
  assert.equal(t[1].up, false)
  assert.equal(t[2].connecting, true)
  assert.equal(t[2].kind, "vpn")
})

test("split-tunnel routes are not a full tunnel", () => {
  const up = NM.parseProfiles(NMCLI)[0]
  const t = NM.withRoutes(up, '[{"dst":"10.20.0.0/16"}]')
  assert.equal(t.fullTunnel, false)
  assert.equal(t.detail, "10.20.0.0/16")
})

test("wg-quick style 0/1 + 128/1 pair counts as full tunnel", () => {
  assert.equal(Shared.isFullTunnel(["0.0.0.0/1", "128.0.0.0/1"]), true)
  assert.equal(Shared.isFullTunnel(["0.0.0.0/1"]), false)
  assert.equal(Shared.isFullTunnel(["default"].map(() => "0.0.0.0/0")), true)
})

test("route 'default' normalises", () => {
  assert.deepEqual(Shared.routeDestinations('[{"dst":"default"},{"dst":"10.0.0.0/8"}]'), ["0.0.0.0/0", "10.0.0.0/8"])
  assert.deepEqual(Shared.routeDestinations("garbage"), [])
})

test("NetBird status", () => {
  const t = NetBird.parseStatus(JSON.stringify({
    daemonStatus: "Connected", netbirdIp: "100.64.1.10/16",
    peers: { total: 7, connected: 3 }, networks: ["0.0.0.0/0"],
  }))
  assert.equal(t.up, true)
  assert.equal(t.detail, "100.64.1.10 · 3/7 peers")
  assert.equal(t.fullTunnel, false) // "networks" is availability, not selection
  assert.equal(NetBird.parseStatus("nope"), null)
  assert.equal(NetBird.parseStatus('{"daemonStatus":"NeedsLogin"}').needsLogin, true)
})

test("NetBird exit node shows as full tunnel via routes", () => {
  const t = NetBird.parseStatus('{"daemonStatus":"Connected","peers":{}}')
  const r = NetBird.withRoutes(t, '[{"dst":"default"}]')
  assert.equal(r.fullTunnel, true)
})

test("Mullvad status", () => {
  const d = Mullvad.parseStatus('{"state":"disconnected","details":{"location":{}}}')
  assert.equal(d.up, false)
  assert.equal(d.fullTunnel, false)
  const c = Mullvad.parseStatus(JSON.stringify({
    state: "connected",
    details: { location: { city: "Zurich", country: "Switzerland", ipv4: "1.2.3.4" } },
  }))
  assert.equal(c.up, true)
  assert.equal(c.fullTunnel, true)
  assert.equal(c.detail, "Zurich, Switzerland · 1.2.3.4")
})

test("WireGuard lists only unowned interfaces", () => {
  const names = WG.parseLinks('[{"ifname":"wt0"},{"ifname":"wg-office"},{"ifname":"home"},{"ifname":"x; rm -rf"}]')
  assert.deepEqual(names, ["wt0", "wg-office", "home"])
  const t = WG.fromLinks(names, ["wg-office"])
  assert.deepEqual(t.map((x) => x.id), ["wg:home"])
})

test("interface name validation rejects shell-ish input", () => {
  assert.equal(WG.validInterface("wg0"), true)
  assert.equal(WG.validInterface("a b"), false)
  assert.equal(WG.validInterface("../etc"), false)
  assert.equal(WG.validInterface("averyveryverylongname"), false)
})

test("several split tunnels at once: no conflict, nothing to warn", () => {
  const nm = NM.withRoutes(NM.parseProfiles(NMCLI)[0], '[{"dst":"10.20.0.0/16"}]')
  const nb = NetBird.withRoutes(NetBird.parseStatus('{"daemonStatus":"Connected","peers":{}}'), '[{"dst":"100.64.0.0/16"}]')
  assert.equal(Shared.conflictWarning([nm, nb]), "")
})

test("two full tunnels warn; Mullvad + others flagged as shadowing", () => {
  const mv = Mullvad.parseStatus('{"state":"connected","details":{"location":{}}}')
  const nb = NetBird.withRoutes(NetBird.parseStatus('{"daemonStatus":"Connected","peers":{}}'), '[{"dst":"default"}]')
  assert.equal(Shared.conflictWarning([mv, nb]), "Mullvad and NetBird both route all traffic")
  assert.equal(Shared.mullvadShadowsOthers([mv, nb]), true)
  assert.equal(Shared.mullvadShadowsOthers([mv]), false)
})

test("sortTunnels puts up first, then alphabetical", () => {
  const s = Shared.sortTunnels([
    { label: "b", up: false }, { label: "z", up: true }, { label: "a", up: false },
  ])
  assert.deepEqual(s.map((x) => x.label), ["z", "a", "b"])
})

const NETWORKS = `Available Networks:

  - ID: Exit Node (exit-amsterdam)
    Network: 0.0.0.0/0, ::/0
    Status: Selected

  - ID: Exit Node (exit-tokyo)
    Network: 0.0.0.0/0, ::/0
    Status: Not Selected

  - ID: office-lan
    Network: 10.50.0.0/24
    Status: Selected
`

test("NetBird parses networks and spots exit nodes", () => {
  const n = NetBird.parseNetworks(NETWORKS)
  assert.equal(n.length, 3)
  assert.equal(n[0].label, "exit-amsterdam")
  assert.equal(n[0].selected, true)
  assert.equal(n[0].exitNode, true)
  assert.equal(n[2].exitNode, false)
  assert.equal(NetBird.exitNodes(n).length, 2)
})

test("selecting an exit node deselects the other, never touches plain networks", () => {
  const n = NetBird.parseNetworks(NETWORKS)
  const cmds = NetBird.selectExitCommands(n, "Exit Node (exit-tokyo)")
  assert.deepEqual(cmds, [
    ["netbird", "networks", "deselect", "--", "Exit Node (exit-amsterdam)"],
    ["netbird", "networks", "select", "-a", "--", "Exit Node (exit-tokyo)"],
  ])
})

test("clearing exit nodes only deselects selected exit nodes", () => {
  const n = NetBird.parseNetworks(NETWORKS)
  assert.deepEqual(NetBird.clearExitCommands(n), [
    ["netbird", "networks", "deselect", "--", "Exit Node (exit-amsterdam)"],
  ])
})

test("selected exit node makes NetBird a full tunnel", () => {
  const base = NetBird.parseStatus('{"daemonStatus":"Connected","netbirdIp":"100.1.1.1/16","peers":{"total":2,"connected":1}}')
  const t = NetBird.withNetworks(base, NetBird.parseNetworks(NETWORKS))
  assert.equal(t.fullTunnel, true)
  assert.equal(t.currentExit, "Exit Node (exit-amsterdam)")
  assert.equal(t.exitNodes.length, 2)
  assert.equal(t.detail, "exit: exit-amsterdam · 100.1.1.1 · 1/2 peers")
})

test("no exit selected: NetBird stays split", () => {
  const base = NetBird.parseStatus('{"daemonStatus":"Connected","peers":{}}')
  const none = NETWORKS.replace("Status: Selected\n\n  - ID: Exit Node (exit-tokyo", "Status: Not Selected\n\n  - ID: Exit Node (exit-tokyo")
  const t = NetBird.withNetworks(base, NetBird.parseNetworks(none))
  assert.equal(t.fullTunnel, false)
  assert.equal(t.currentExit, "")
})

const Compose = load("Compose.js")

const POLL = `@@NM
${NMCLI}
@@NB
{"daemonStatus":"Connected","netbirdIp":"100.64.1.10/16","peers":{"total":7,"connected":3}}
@@NBN
${NETWORKS}
@@MV
{"state":"disconnected","details":{"location":{}}}
@@LINKS
[{"ifname":"wt0"},{"ifname":"wg-office"},{"ifname":"home"}]
@@R4
[{"dst":"default","dev":"enp5s0"},{"dst":"10.20.0.0/16","dev":"wg-office","protocol":"static"},
 {"dst":"100.64.0.0/16","dev":"wt0"},{"dst":"default","dev":"wt0","table":"7120"},
 {"dst":"127.0.0.1","dev":"lo","type":"local","table":"local"},{"dst":"10.9.0.0/24","dev":"home"}]
@@R6
[{"dst":"::/0","dev":"wt0","table":"7120"},{"dst":"fe80::/64","dev":"home"}]
`

test("routesByDevice skips local/link-local noise and normalises default", () => {
  const r = Shared.routesByDevice('[{"dst":"default","dev":"a"},{"dst":"1.1.1.1","dev":"lo","type":"local"}]', '[{"dst":"default","dev":"a"},{"dst":"fe80::/64","dev":"a"}]')
  assert.deepEqual(r, { a: ["0.0.0.0/0", "::/0"] })
})

test("compose: NM split tunnel, NetBird exit node, unowned WG, all at once", () => {
  const b = Compose.build(POLL)
  const by = Object.fromEntries(b.tunnels.map((t) => [t.id, t]))
  assert.equal(by["nm:aaaa1111"].up, true)
  assert.equal(by["nm:aaaa1111"].fullTunnel, false)
  assert.equal(by["nm:aaaa1111"].detail, "10.20.0.0/16")
  assert.equal(by["netbird"].fullTunnel, true)
  assert.equal(by["netbird"].currentExit, "Exit Node (exit-amsterdam)")
  assert.equal(by["wg:home"].up, true)
  assert.equal(by["wg:wg-office"], undefined) // owned by NM
  assert.equal(by["wg:wt0"], undefined) // owned by NetBird
  assert.equal(by["mullvad"].up, false)
  assert.equal(b.warning, "") // only NetBird is full
  assert.equal(b.note, "")
  assert.equal(b.tunnels[0].up, true) // sorted: connected first
})

test("compose: Mullvad up alongside others gets the note and a conflict", () => {
  const b = Compose.build(POLL.replace('"state":"disconnected"', '"state":"connected"'))
  assert.equal(b.warning, "NetBird and Mullvad both route all traffic")
  assert.equal(b.note.indexOf("Mullvad blocks"), 0)
})

test("compose: missing tools just yield no tunnels", () => {
  const b = Compose.build("@@NM\n@@NB\n@@MV\n")
  assert.equal(b.tunnels.length, 0)
})

test("compose: toggle commands per backend", () => {
  const b = Compose.build(POLL)
  const by = Object.fromEntries(b.tunnels.map((t) => [t.id, t]))
  assert.deepEqual(Compose.toggleCommands(by["nm:aaaa1111"]), [["nmcli", "connection", "down", "uuid", "aaaa1111"]])
  assert.deepEqual(Compose.toggleCommands(by["nm:bbbb2222"]), [["nmcli", "connection", "up", "uuid", "bbbb2222"]])
  assert.deepEqual(Compose.toggleCommands(by["netbird"]), [["netbird", "down"]])
  assert.deepEqual(Compose.toggleCommands(by["mullvad"]), [["mullvad", "connect"]])
  assert.deepEqual(Compose.toggleCommands(by["wg:home"]), [["pkexec", "wg-quick", "down", "home"]])
})

test("compose: clicking the selected exit node clears it, another switches", () => {
  const b = Compose.build(POLL)
  const nb = b.tunnels.find((t) => t.id === "netbird")
  assert.equal(Compose.exitCommands(b.networks, nb, "Exit Node (exit-amsterdam)").length, 1)
  assert.equal(Compose.exitCommands(b.networks, nb, "Exit Node (exit-amsterdam)")[0][2], "deselect")
  assert.equal(Compose.exitCommands(b.networks, nb, "Exit Node (exit-tokyo)").length, 2)
})

test("poll script: a tool without a trailing newline does not swallow the next marker", () => {
  const out = require("node:child_process").execFileSync("sh", ["-c", `
    ${Compose.POLL_SCRIPT.split("\n").slice(0, 3).join("\n")}
    m A; printf 'no-newline'
    m B; echo ok`]).toString()
  const s = Compose.parseSections(out)
  assert.equal(s.A.trim(), "no-newline")
  assert.equal(s.B.trim(), "ok")
})

test("NetBird exposes peers, connected first, with names trimmed", () => {
  const t = NetBird.parseStatus(JSON.stringify({
    daemonStatus: "Connected", netbirdIp: "100.1.1.1/16", fqdn: "me.netbird.example",
    management: { url: "https://x", connected: true },
    peers: { total: 2, connected: 1, details: [
      { fqdn: "zzz.netbird.example", netbirdIp: "100.1.1.9", status: "Idle", connectionType: "-", latency: 0 },
      { fqdn: "srv.netbird.example", netbirdIp: "100.1.1.2", status: "Connected", connectionType: "P2P", latency: 12000000 },
    ] },
  }))
  assert.deepEqual(t.peers.map((p) => p.name), ["srv", "zzz"])
  assert.equal(t.peers[0].latencyMs, 12)
  assert.equal(t.peers[0].connectionType, "P2P")
  assert.equal(t.peers[1].connectionType, "")
  assert.equal(t.ip, "100.1.1.1")
  assert.equal(t.managementOk, true)
})

const RELAYS = `Albania (al)
\tTirana (tia) @ 41.32795°N, 19.81902°W
\t\tal-tia-wg-001 (45.142.26.2, 2a04::f001) - hosted by iRegister (rented)
\t\tal-tia-wg-002 (62.101.165.2, 2a04::f001) - hosted by iRegister (rented)

Australia (au)
\tAdelaide (adl) @ -34.9°N, 138.5°W
\t\tau-adl-wg-301 (103.214.20.50, 2404::c1f) - hosted by hostuniversal (rented)
\tSydney (syd) @ -33.8°N, 151.2°W
\t\tau-syd-wg-001 (146.70.200.2, 2001::f001) - hosted by M247 (rented)
\t\tau-syd-wg-002 (146.70.200.3, 2001::f002) - hosted by M247 (rented)

Austria (at)
\tVienna (vie) @ 48.2°N, 16.3°W
\t\tat-vie-wg-001 (1.2.3.4, 2001::1) - hosted by x (rented)
`

test("mullvad: relay list parses countries, cities and relay counts", () => {
  const r = Mullvad.parseRelays(RELAYS)
  assert.deepEqual(r.map((c) => c.code), ["al", "au", "at"]) // by name: Albania, Australia, Austria
  const au = r.find((c) => c.code === "au")
  assert.deepEqual(au.cities.map((c) => c.code), ["adl", "syd"])
  assert.equal(au.relays, 3)
  assert.equal(au.cities[1].relays, 2)
})

test("mullvad: stored location, as city, country or pinned server", () => {
  assert.deepEqual(Mullvad.parseRelayGet("Generic constraints\n    Location:               city osa, jp\n"), { country: "jp", city: "osa", hostname: "" })
  assert.deepEqual(Mullvad.parseRelayGet("    Location:   country se"), { country: "se", city: "", hostname: "" })
  assert.equal(Mullvad.parseRelayGet("    Location:   hostname se-got-wg-001").city, "got")
  assert.deepEqual(Mullvad.parseRelayGet("    Location:   any"), { country: "", city: "", hostname: "" })
})

test("mullvad: search by country, city or code", () => {
  const r = Mullvad.parseRelays(RELAYS)
  assert.deepEqual(Mullvad.filterCountries(r, "").length, 3)
  const aus = Mullvad.filterCountries(r, "austral")
  assert.deepEqual(aus.map((x) => x.country.code), ["au"])
  assert.equal(aus[0].cityOnly, false)
  assert.equal(aus[0].cities.length, 2)
  const syd = Mullvad.filterCountries(r, "sydney")
  assert.equal(syd[0].cityOnly, true)
  assert.deepEqual(syd[0].cities.map((c) => c.code), ["syd"])
  assert.deepEqual(Mullvad.filterCountries(r, "vie").map((x) => x.country.code), ["at"]) // city code
  assert.deepEqual(Mullvad.filterCountries(r, "zzz"), [])
})

test("mullvad: location commands set then connect, and refuse odd codes", () => {
  assert.deepEqual(Mullvad.connectToCommands("se", "got"), [["mullvad", "relay", "set", "location", "se", "got"], ["mullvad", "connect"]])
  assert.deepEqual(Mullvad.connectToCommands("se", ""), [["mullvad", "relay", "set", "location", "se"], ["mullvad", "connect"]])
  assert.deepEqual(Mullvad.connectToCommands("se; reboot", ""), [])
  assert.deepEqual(Mullvad.connectToCommands("--help", ""), [])
})

const Tailscale = load("Tailscale.js")

const TS_STATUS = JSON.stringify({
  Version: "1.74.1", BackendState: "Running", AuthURL: "",
  TailscaleIPs: ["100.101.102.103", "fd7a:115c:a1e0::1"],
  Self: { HostName: "laptop", DNSName: "laptop.tail1234.ts.net.", OS: "linux", TailscaleIPs: ["100.101.102.103", "fd7a:115c:a1e0::1"] },
  CurrentTailnet: { Name: "me@example.com" },
  Peer: {
    "nodekey:aaa": { HostName: "nas", DNSName: "nas.tail1234.ts.net.", OS: "linux", TailscaleIPs: ["100.100.1.1"], Online: true, CurAddr: "1.2.3.4:41641", ExitNodeOption: false },
    "nodekey:bbb": { HostName: "vps", DNSName: "vps.tail1234.ts.net.", OS: "linux", TailscaleIPs: ["100.100.1.2"], Online: true, Relay: "fra", ExitNodeOption: true, ExitNode: true },
    "nodekey:ccc": { HostName: "phone", DNSName: "phone.tail1234.ts.net.", OS: "android", TailscaleIPs: ["100.100.1.3"], Online: false },
    "nodekey:ddd": { HostName: "old-exit", DNSName: "old-exit.tail1234.ts.net.", OS: "linux", TailscaleIPs: ["100.100.1.4"], Online: false, ExitNodeOption: true },
  },
})

test("tailscale: running state, peers, and the selected exit node", () => {
  const t = Tailscale.parseStatus(TS_STATUS)
  assert.equal(t.up, true)
  assert.equal(t.ip, "100.101.102.103")
  assert.equal(t.fqdn, "laptop.tail1234.ts.net")
  assert.equal(t.tailnet, "me@example.com")
  assert.equal(t.peersConnected, 2)
  assert.equal(t.peersTotal, 4)
  assert.deepEqual(t.peers.map((p) => p.name), ["nas", "vps", "old-exit", "phone"]) // online first
  assert.equal(t.peers[0].connectionType, "direct")
  assert.equal(t.peers[1].connectionType, "relay")
  assert.equal(t.fullTunnel, true)
  assert.equal(t.currentExit, "100.100.1.2")
  assert.equal(t.detail, "exit: vps · 100.101.102.103 · 2/4 peers")
})

test("tailscale: offline exit nodes are hidden unless selected", () => {
  const t = Tailscale.parseStatus(TS_STATUS)
  assert.deepEqual(t.exitNodes.map((e) => e.label), ["vps"])
  const noneOn = Tailscale.parseStatus(TS_STATUS.replace('"ExitNode":true', '"ExitNode":false'))
  assert.equal(noneOn.fullTunnel, false)
  assert.equal(noneOn.currentExit, "")
})

test("tailscale: stopped, needs login, and no daemon", () => {
  const stopped = Tailscale.parseStatus('{"BackendState":"Stopped","Peer":{}}')
  assert.equal(stopped.up, false)
  assert.equal(stopped.detail, "Stopped")
  const login = Tailscale.parseStatus('{"BackendState":"NeedsLogin","AuthURL":"https://login.tailscale.com/a/abc123"}')
  assert.equal(login.needsLogin, true)
  assert.equal(login.authUrl, "https://login.tailscale.com/a/abc123")
  assert.equal(Tailscale.parseStatus('{"BackendState":"NeedsLogin","AuthURL":"javascript:alert(1)"}').authUrl, "")
  assert.equal(Tailscale.parseStatus(""), null)
  assert.equal(Tailscale.parseStatus("not json"), null)
})

test("tailscale: exit node commands", () => {
  const t = Tailscale.parseStatus(TS_STATUS)
  assert.deepEqual(Tailscale.exitCommands(t, "100.100.1.2"), [["tailscale", "set", "--exit-node="]]) // selected: clears
  assert.deepEqual(Tailscale.exitCommands(t, "100.100.1.9"), [["tailscale", "set", "--exit-node=100.100.1.9"]])
  assert.deepEqual(Tailscale.exitCommands(t, "evil; reboot"), [])
})

test("tailscale: operator hint and command", () => {
  assert.equal(Tailscale.needsOperator("Access denied: prefs write access denied\nUse 'sudo tailscale up' or 'sudo tailscale set --operator=$USER'"), true)
  assert.equal(Tailscale.needsOperator("some other failure"), false)
  assert.deepEqual(Tailscale.operatorCommand("menno"), [["pkexec", "tailscale", "set", "--operator=menno"]])
  assert.deepEqual(Tailscale.operatorCommand("a b; rm"), [])
})

test("compose: tailscale joins the list, gets routes by device, toggles", () => {
  const poll = `@@TS\n${TS_STATUS}\n@@R4\n[{"dst":"100.64.0.0/10","dev":"tailscale0"},{"dst":"default","dev":"tailscale0","table":"52"}]\n@@R6\n[]\n`
  const b = Compose.build(poll)
  const t = b.tunnels.find((x) => x.id === "tailscale")
  assert.equal(t.device, "tailscale0")
  assert.equal(t.fullTunnel, true)
  assert.deepEqual(Compose.toggleCommands(t), [["tailscale", "down"]])
  assert.deepEqual(Compose.exitCommands([], t, "100.100.1.9"), [["tailscale", "set", "--exit-node=100.100.1.9"]])
  assert.equal(Shared.isForeignDevice("tailscale0"), true)
})

test("mullvad: settings parse from the three getters", () => {
  const s = Mullvad.parseSettings("Block traffic when the VPN is disconnected: on\nLocal network sharing setting: allow\nAutoconnect: off\n")
  assert.deepEqual(s, { lockdown: true, lan: true, autoconnect: false })
  assert.deepEqual(Mullvad.parseSettings("Block traffic when the VPN is disconnected: off\nLocal network sharing setting: block\nAutoconnect: on\n"), { lockdown: false, lan: false, autoconnect: true })
  assert.deepEqual(Mullvad.parseSettings(""), { lockdown: false, lan: false, autoconnect: false })
})

test("mullvad: setting commands, and nothing for unknown keys", () => {
  assert.deepEqual(Mullvad.settingCommands("lockdown", true), [["mullvad", "lockdown-mode", "set", "on"]])
  assert.deepEqual(Mullvad.settingCommands("lan", true), [["mullvad", "lan", "set", "allow"]])
  assert.deepEqual(Mullvad.settingCommands("lan", false), [["mullvad", "lan", "set", "block"]])
  assert.deepEqual(Mullvad.settingCommands("autoconnect", false), [["mullvad", "auto-connect", "set", "off"]])
  assert.deepEqual(Mullvad.settingCommands("rm -rf", true), [])
})

test("compose: installed tools are reported even when their daemon is down", () => {
  const b = Compose.build("@@INST\nnetbird\nnmcli\n@@NB\n@@TS\n")
  assert.deepEqual(b.installed, { netbird: true, nmcli: true })
  assert.equal(b.tunnels.length, 0)
})

test("NetBird peers are named by their first label", () => {
  const t = NetBird.parseStatus(JSON.stringify({ daemonStatus: "Connected", peers: { total: 1, connected: 1, details: [
    { fqdn: "homeserver.netbird.example.com", netbirdIp: "100.1.1.5", status: "Connected" } ] } }))
  assert.equal(t.peers[0].name, "homeserver")
})

// ---- NetBird profiles -------------------------------------------------------

const PROFILES = `NAME      ACTIVE
default   
personal  
work      *
`

// netbird 0.78 with --show-id: the built-in profile renamed, another one named
// "default". Selecting by the name "default" would pick the wrong one.
const PROFILES_ID = `ID        NAME       ACTIVE
default   Auerswald  
87ed9011  default    ✓
`

test("NetBird parses the profile table and marks the active one", () => {
  assert.deepEqual(NetBird.parseProfiles(PROFILES), [
    { id: "default", name: "default", active: false },
    { id: "personal", name: "personal", active: false },
    { id: "work", name: "work", active: true },
  ])
  assert.deepEqual(NetBird.parseProfiles("NAME      ACTIVE\ndefault   ✓\nwork      \n"), [
    { id: "default", name: "default", active: true },
    { id: "work", name: "work", active: false },
  ])
})

test("NetBird parses the profile table with IDs", () => {
  assert.deepEqual(NetBird.parseProfiles(PROFILES_ID), [
    { id: "default", name: "Auerswald", active: false },
    { id: "87ed9011", name: "default", active: true },
  ])
})

test("NetBird parses the older check-mark profile list", () => {
  const old = "Found 2 profiles:\n✓ default\n✗ work\n"
  assert.deepEqual(NetBird.parseProfiles(old), [
    { id: "default", name: "default", active: true },
    { id: "work", name: "work", active: false },
  ])
})

test("NetBird profiles: nothing usable gives an empty list", () => {
  assert.deepEqual(NetBird.parseProfiles(""), [])
  assert.deepEqual(NetBird.parseProfiles("NAME      ACTIVE\n"), [])
  assert.deepEqual(NetBird.parseProfiles("Error: daemon not running"), [])
})

test("NetBird folds profiles into the tunnel", () => {
  const base = NetBird.parseStatus('{"daemonStatus":"Connected","peers":{}}')
  const t = NetBird.withProfiles(base, NetBird.parseProfiles(PROFILES))
  assert.equal(t.profile, "work")
  assert.equal(t.profiles.length, 3)
  assert.equal(base.profiles, undefined) // not mutated
})

test("NetBird selects a profile by ID, not by a name that shadows one", () => {
  const base = NetBird.parseStatus('{"daemonStatus":"Idle","peers":{}}')
  const t = NetBird.withProfiles(base, NetBird.parseProfiles(PROFILES_ID))
  assert.equal(t.profile, "87ed9011")
  assert.deepEqual(NetBird.switchProfileCommands(t, "default"), [
    ["netbird", "profile", "select", "--", "default"],
  ])
  assert.deepEqual(NetBird.switchProfileCommands(t, "87ed9011"), [])
})

test("NetBird profile names are validated before reaching a command", () => {
  assert.equal(NetBird.validProfile("work"), true)
  assert.equal(NetBird.validProfile("my-home_2.net"), true)
  assert.equal(NetBird.validProfile("-rf"), false)
  assert.equal(NetBird.validProfile("a b"), false)
  assert.equal(NetBird.validProfile(""), false)
  assert.equal(NetBird.validProfile("x".repeat(65)), false)
})

test("switching profile while up reconnects on the new one", () => {
  const t = { backend: "netbird", up: true, connecting: false, profile: "work" }
  assert.deepEqual(NetBird.switchProfileCommands(t, "personal"), [
    ["netbird", "down"],
    ["netbird", "profile", "select", "--", "personal"],
    ["netbird", "up"],
  ])
})

test("switching profile while down only selects it", () => {
  const t = { backend: "netbird", up: false, connecting: false, profile: "work" }
  assert.deepEqual(NetBird.switchProfileCommands(t, "personal"), [
    ["netbird", "profile", "select", "--", "personal"],
  ])
})

test("switching to the active or an invalid profile does nothing", () => {
  const t = { backend: "netbird", up: true, connecting: false, profile: "work" }
  assert.deepEqual(NetBird.switchProfileCommands(t, "work"), [])
  assert.deepEqual(NetBird.switchProfileCommands(t, "--help"), [])
})

test("compose: the poll carries NetBird profiles", () => {
  const b = Compose.build(POLL + "@@NBP\n" + PROFILES)
  const nb = b.tunnels.find((t) => t.id === "netbird")
  assert.equal(nb.profile, "work")
  assert.deepEqual(nb.profiles.map((p) => p.name), ["default", "personal", "work"])
  assert.equal(Compose.POLL_SCRIPT.includes("netbird profile list --show-id"), true)
})

// ---- NetBird login ----------------------------------------------------------

test("NetBird login runs up without letting NetBird open the browser", () => {
  assert.deepEqual(NetBird.LOGIN_ARGS, ["netbird", "up", "--no-browser"])
  assert.equal(NetBird.isUpCommand(["netbird", "up"]), true)
  assert.equal(NetBird.isUpCommand(["netbird", "down"]), false)
  assert.equal(NetBird.isUpCommand(["netbird", "profile", "select", "--", "up"]), false)
})

test("NetBird login URL is picked out of up's output", () => {
  assert.equal(NetBird.loginUrlFrom("https://login.example.com/oauth2/authorize?client_id=x&state=y"),
    "https://login.example.com/oauth2/authorize?client_id=x&state=y")
  assert.equal(NetBird.loginUrlFrom("  use this URL to log in: https://idp.example.com/device?user_code=ABCD-EFGH  "),
    "https://idp.example.com/device?user_code=ABCD-EFGH")
  assert.equal(NetBird.loginUrlFrom("Please do the SSO login in your browser."), "")
  assert.equal(NetBird.loginUrlFrom("Connected"), "")
})

test("NetBird login URL refuses anything that is not plain https", () => {
  assert.equal(NetBird.loginUrlFrom("http://login.example.com/x"), "")
  assert.equal(NetBird.loginUrlFrom("javascript:alert(1)"), "")
  assert.equal(NetBird.loginUrlFrom("https://evil.example.com/$(reboot)"), "")
  assert.equal(NetBird.loginUrlFrom("https://a.example.com/`id`"), "")
})

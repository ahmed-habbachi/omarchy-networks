.pragma library

// Made-up machine for screenshots and development: no real names, addresses
// or networks. Switched on from the state file (see StateStore, Panel); with
// it on, the widget shows this instead of polling and does nothing when
// clicked. Addresses are from the documentation ranges (RFC 5737, RFC 3849).

var NETBIRD = JSON.stringify({
  daemonStatus: "Connected", netbirdIp: "100.64.1.10/16", fqdn: "demo-laptop.netbird.example",
  management: { url: "https://netbird.example.com:443", connected: true },
  peers: { total: 5, connected: 3, details: [
    { fqdn: "nas.netbird.example", netbirdIp: "100.64.1.21", status: "Connected", connectionType: "P2P", latency: 4000000 },
    { fqdn: "raspberrypi.netbird.example", netbirdIp: "100.64.1.22", status: "Connected", connectionType: "P2P", latency: 9000000 },
    { fqdn: "homeserver.netbird.example", netbirdIp: "100.64.1.23", status: "Connected", connectionType: "Relayed", latency: 38000000 },
    { fqdn: "desktop.netbird.example", netbirdIp: "100.64.1.24", status: "Idle", connectionType: "-", latency: 0 },
    { fqdn: "phone.netbird.example", netbirdIp: "100.64.1.25", status: "Idle", connectionType: "-", latency: 0 }
  ] }
})

var TAILSCALE = JSON.stringify({
  BackendState: "Running", AuthURL: "",
  TailscaleIPs: ["100.101.102.103"],
  Self: { HostName: "demo-laptop", DNSName: "demo-laptop.tail-demo.ts.net.", OS: "linux", TailscaleIPs: ["100.101.102.103"] },
  CurrentTailnet: { Name: "demo@example.com" },
  Peer: {
    "nodekey:1": { HostName: "nas", DNSName: "nas.tail-demo.ts.net.", OS: "linux", TailscaleIPs: ["100.100.1.1"], Online: true, CurAddr: "203.0.113.5:41641", ExitNodeOption: false },
    "nodekey:2": { HostName: "vps-frankfurt", DNSName: "vps-frankfurt.tail-demo.ts.net.", OS: "linux", TailscaleIPs: ["100.100.1.2"], Online: true, Relay: "fra", ExitNodeOption: true, ExitNode: false },
    "nodekey:3": { HostName: "vps-singapore", DNSName: "vps-singapore.tail-demo.ts.net.", OS: "linux", TailscaleIPs: ["100.100.1.3"], Online: true, CurAddr: "203.0.113.9:41641", ExitNodeOption: true, ExitNode: false },
    "nodekey:4": { HostName: "phone", DNSName: "phone.tail-demo.ts.net.", OS: "android", TailscaleIPs: ["100.100.1.4"], Online: false }
  }
})

var MULLVAD = JSON.stringify({
  state: "connected",
  details: { location: { city: "Gothenburg", country: "Sweden", ipv4: "203.0.113.7" }, locked_down: false }
})

var VPN_POLL = [
  "@@NM",
  "Wired connection 1:00000000-0000-4000-8000-000000000001:802-3-ethernet:enp5s0:activated:/run/NetworkManager/system-connections/Wired connection 1.nmconnection",
  "Office WireGuard:00000000-0000-4000-8000-000000000010:wireguard:wg-office:activated:/etc/NetworkManager/system-connections/office.nmconnection",
  "Travel WireGuard:00000000-0000-4000-8000-000000000011:wireguard:::/etc/NetworkManager/system-connections/travel.nmconnection",
  "Home OpenVPN:00000000-0000-4000-8000-000000000012:vpn:::/etc/NetworkManager/system-connections/home.nmconnection",
  "@@TS", TAILSCALE,
  "@@NB", NETBIRD,
  "@@NBN",
  "Available Networks:",
  "",
  "  - ID: Exit Node (exit-amsterdam)",
  "    Network: 0.0.0.0/0, ::/0",
  "    Status: Not Selected",
  "",
  "  - ID: Exit Node (exit-tokyo)",
  "    Network: 0.0.0.0/0, ::/0",
  "    Status: Not Selected",
  "",
  "@@NBP",
  "ID        NAME      ACTIVE",
  "default   work      ",
  "87ed9011  personal  ✓",
  "@@INST", "netbird", "tailscale", "mullvad", "nmcli",
  "@@MV", MULLVAD,
  "@@MVR", "Generic constraints", "    Location:               city got, se",
  "@@MVS",
  "Block traffic when the VPN is disconnected: off",
  "Local network sharing setting: block",
  "Autoconnect: off",
  "@@LINKS",
  "[{\"ifname\":\"wg-office\"}]",
  "@@R4",
  "[{\"dst\":\"10.20.0.0/16\",\"dev\":\"wg-office\"},{\"dst\":\"100.64.0.0/16\",\"dev\":\"wt0\"},{\"dst\":\"100.64.0.0/10\",\"dev\":\"tailscale0\"}]",
  "@@R6", "[]",
  ""
].join("\n")

// Countries as [name, code, [[city, code, relays]]]; the relay list is the
// format `mullvad relay list` prints.
var COUNTRIES = [
  ["Australia", "au", [["Melbourne", "mel", 3], ["Sydney", "syd", 4]]],
  ["Austria", "at", [["Vienna", "vie", 3]]],
  ["Belgium", "be", [["Brussels", "bru", 2]]],
  ["Canada", "ca", [["Montreal", "yul", 3], ["Toronto", "yyz", 4], ["Vancouver", "van", 2]]],
  ["Denmark", "dk", [["Copenhagen", "cph", 3]]],
  ["Finland", "fi", [["Helsinki", "hel", 2]]],
  ["France", "fr", [["Paris", "par", 5]]],
  ["Germany", "de", [["Berlin", "ber", 3], ["Frankfurt", "fra", 6]]],
  ["Japan", "jp", [["Osaka", "osa", 3], ["Tokyo", "tyo", 4]]],
  ["Netherlands", "nl", [["Amsterdam", "ams", 8]]],
  ["Norway", "no", [["Oslo", "osl", 3]]],
  ["Sweden", "se", [["Gothenburg", "got", 3], ["Malmo", "mma", 2], ["Stockholm", "sto", 5]]],
  ["Switzerland", "ch", [["Zurich", "zrh", 4]]],
  ["United Kingdom", "gb", [["London", "lon", 7], ["Manchester", "mnc", 2]]]
]

var RELAY_LIST = COUNTRIES.map(function(c) {
  return c[0] + " (" + c[1] + ")\n" + c[2].map(function(city) {
    var lines = ["\t" + city[0] + " (" + city[1] + ") @ 0.0°N, 0.0°E"]
    for (var i = 1; i <= city[2]; i++)
      lines.push("\t\t" + c[1] + "-" + city[1] + "-wg-00" + i + " (203.0.113." + i + ", 2001:db8::" + i + ") - hosted by Example (rented)")
    return lines.join("\n")
  }).join("\n")
}).join("\n\n") + "\n"

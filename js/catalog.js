/*
 * Sophos TCO Calculator - CATALOG (edit me)
 * ------------------------------------------------------------------
 * Placeholder prices, the generic starting point, and the University of Oxford preset.
 * Every currency amount is an ILLUSTRATIVE PLACEHOLDER, not a vendor price list.
 * Replace it with the customer's agreement and your Sophos quote.
 *
 * Licence line units:
 *   endpoint  -> customer.endpoints
 *   server    -> customer.servers
 *   user      -> customer.users
 *   device    -> endpoints + servers
 *   flat      -> the price is one annual amount (quantity 1)
 *
 * qtyMode "estate" sets additional = basis - owned (minimum 0).
 * qtyMode "manual" uses the additional figure typed in.
 * Owned licences are sunk (excluded) unless the vendor's countRenewals is true.
 *
 * siemMode:
 *   included     -> no £/GB charge (Sophos Next-Gen SIEM)
 *   consumption  -> GB/day × 365 × £/GB, plus retention beyond the included days
 *   none         -> no SIEM line
 */
window.ROI_CATALOG = {
  version: "2026.12",

  currencies: { GBP: "£", USD: "$", EUR: "€", AUD: "A$", CAD: "C$", INR: "₹" },

  units: [
    ["endpoint", "Endpoints"],
    ["server", "Servers"],
    ["user", "Users"],
    ["device", "EP + servers"],
    ["flat", "Annual total"]
  ],

  // Generic starter. Not the Oxford estate — load that preset for the worked scenario.
  defaults: {
    customer: { name: "", currency: "GBP", term: 3, endpoints: 2000, servers: 100, users: 2000 },
    ingest: { gbPerDay: 20, retentionDays: 365, growth: 0.10 },
    legacy: {
      on: true,
      name: "Legacy log and flow tooling",
      systems: 0,
      costPerSystem: 2000,
      subscription: 0,
      fte: 0,
      fteCost: 65000
    },
    people: { analystCost: 65000, incidents: 4, adHocIr: 20000 },
    vendors: {
      sophos: {
        name: "Sophos",
        on: true,
        note: "Per-device licences. Turn SIEM to “included” when Next-Gen SIEM covers ingest.",
        countRenewals: false,
        oneTime: 0,
        lines: [
          { id: "xdr-ep", name: "Sophos XDR", unit: "endpoint", price: 45, owned: 0, qtyMode: "estate" },
          { id: "xdr-sv", name: "Sophos XDR (servers)", unit: "server", price: 80, owned: 0, qtyMode: "estate" },
          { id: "ngsiem", name: "Sophos Next-Gen SIEM", unit: "device", price: 15, owned: 0, qtyMode: "estate" },
          { id: "itdr", name: "Sophos ITDR", unit: "user", price: 8, owned: 0, qtyMode: "estate" }
        ],
        siemMode: "included",
        siemName: "Sophos Next-Gen SIEM",
        pricePerGb: 0,
        includedRetentionDays: 365,
        retentionPerGbMonth: 0,
        irMode: "retainer",
        irRetainer: 15000,
        analystFte: 2,
        replacesLegacy: true
      },
      microsoft: {
        name: "Microsoft",
        on: true,
        note: "Put already-owned licences in Owned. They are excluded until you include renewals.",
        countRenewals: false,
        oneTime: 0,
        lines: [
          { id: "m365", name: "Microsoft 365 E5 Security / Defender", unit: "user", price: 55, owned: 0, qtyMode: "estate" }
        ],
        siemMode: "consumption",
        siemName: "Microsoft Sentinel",
        pricePerGb: 3,
        includedRetentionDays: 90,
        retentionPerGbMonth: 0.08,
        irMode: "adhoc",
        irRetainer: 0,
        analystFte: 3,
        replacesLegacy: false
      },
      crowdstrike: {
        name: "CrowdStrike",
        on: true,
        note: "Per-endpoint modules plus a consumption SIEM. Add or delete lines to match the bid.",
        countRenewals: false,
        oneTime: 0,
        lines: [
          { id: "cs-ep", name: "Falcon endpoint protection", unit: "endpoint", price: 50, owned: 0, qtyMode: "estate" },
          { id: "cs-sv", name: "Falcon for servers", unit: "server", price: 100, owned: 0, qtyMode: "estate" },
          { id: "cs-id", name: "Falcon Identity Protection", unit: "user", price: 12, owned: 0, qtyMode: "estate" }
        ],
        siemMode: "consumption",
        siemName: "Falcon Next-Gen SIEM",
        pricePerGb: 2.5,
        includedRetentionDays: 7,
        retentionPerGbMonth: 0.10,
        irMode: "retainer",
        irRetainer: 20000,
        analystFte: 2.5,
        replacesLegacy: false
      }
    }
  },

  /*
   * University of Oxford
   * Facts from the scenario: 50k endpoints, 10k servers, Sophos XDR + NG SIEM + ITDR + IR retainer,
   * 20k A5 already owned (40k more to cover 60k devices), Sentinel consumption, CrowdStrike in the bid,
   * NetFlow collectors on 120 systems plus Elastic.
   * Every price, GB/day and FTE figure below is a PLACEHOLDER the owner must replace.
   */
  presets: [
    {
      id: "oxford",
      name: "University of Oxford",
      note: "University of Oxford scenario: 50,000 endpoints, 10,000 servers, 20,000 A5 already owned, NetFlow on 120 systems plus Elastic. Every price, the GB/day figure and the FTE counts are placeholders — replace them before you share the numbers.",
      customer: { name: "University of Oxford", currency: "GBP", term: 3, endpoints: 50000, servers: 10000, users: 50000 },
      ingest: { gbPerDay: 250, retentionDays: 365, growth: 0.10 },
      legacy: {
        on: true,
        name: "Custom NetFlow on core infrastructure + Elastic log management",
        systems: 120,
        costPerSystem: 2500,
        subscription: 80000,
        fte: 2,
        fteCost: 70000
      },
      people: { analystCost: 70000, incidents: 6, adHocIr: 35000 },
      vendors: {
        sophos: {
          name: "Sophos",
          on: true,
          note: "Proposal: XDR, Next-Gen SIEM, ITDR and an incident-response retainer. Per-device licensing. Ingest and a year of storage are included, so there is no £/GB charge.",
          countRenewals: false,
          oneTime: 0,
          lines: [
            { id: "xdr-ep", name: "Sophos XDR", unit: "endpoint", price: 42, owned: 0, qtyMode: "estate" },
            { id: "xdr-sv", name: "Sophos XDR (servers)", unit: "server", price: 75, owned: 0, qtyMode: "estate" },
            { id: "ngsiem", name: "Sophos Next-Gen SIEM", unit: "device", price: 10, owned: 0, qtyMode: "estate" },
            { id: "itdr", name: "Sophos ITDR", unit: "user", price: 6, owned: 0, qtyMode: "estate" }
          ],
          siemMode: "included",
          siemName: "Sophos Next-Gen SIEM",
          pricePerGb: 0,
          includedRetentionDays: 365,
          retentionPerGbMonth: 0,
          irMode: "retainer",
          irRetainer: 50000,
          analystFte: 3,
          replacesLegacy: true
        },
        microsoft: {
          name: "Microsoft",
          on: true,
          note: "20,000 A5 licences are already owned and excluded while renewals are off. Additional A5s cover the rest of the estate (endpoints + servers). Sentinel is consumption-priced.",
          countRenewals: false,
          oneTime: 0,
          lines: [
            { id: "a5", name: "Microsoft 365 A5 (includes Defender)", unit: "device", price: 48, owned: 20000, qtyMode: "estate" }
          ],
          siemMode: "consumption",
          siemName: "Microsoft Sentinel",
          pricePerGb: 3,
          includedRetentionDays: 90,
          retentionPerGbMonth: 0.08,
          irMode: "adhoc",
          irRetainer: 0,
          analystFte: 5,
          replacesLegacy: false
        },
        crowdstrike: {
          name: "CrowdStrike",
          on: true,
          note: "Per-endpoint and per-server modules, identity, and a consumption SIEM. Edit the lines to match the modules in the bid.",
          countRenewals: false,
          oneTime: 0,
          lines: [
            { id: "cs-ep", name: "Falcon endpoint protection", unit: "endpoint", price: 55, owned: 0, qtyMode: "estate" },
            { id: "cs-sv", name: "Falcon for servers", unit: "server", price: 100, owned: 0, qtyMode: "estate" },
            { id: "cs-id", name: "Falcon Identity Protection", unit: "user", price: 8, owned: 0, qtyMode: "estate" }
          ],
          siemMode: "consumption",
          siemName: "Falcon Next-Gen SIEM",
          pricePerGb: 2.2,
          includedRetentionDays: 7,
          retentionPerGbMonth: 0.10,
          irMode: "retainer",
          irRetainer: 70000,
          analystFte: 4,
          replacesLegacy: false
        }
      }
    }
  ],

  sources: [
    { id: "S1", text: "Sophos Next-Gen SIEM is an add-on to XDR/MDR, licensed to match users and servers, with 13 months of retention by default.", url: "https://docs.sophos.com/fusion/Customer/help/en-us/ManageYourProducts/XDRSecOps/NGSIEM/index.html" },
    { id: "S2", text: "Sophos Next-Gen SIEM FAQ: priced on users and servers, no ingestion-based charges.", url: "https://community.sophos.com/sophos-xdr/upgrade-center/f/faq/151037/introducing-sophos-next-gen-siem-new-optional-add-on" },
    { id: "S3", text: "Microsoft Sentinel billing: analytics logs are pay-as-you-go per GB or a commitment tier. 90 days of retention is included; longer retention is charged. Public rates are in USD.", url: "https://learn.microsoft.com/en-us/azure/sentinel/billing" },
    { id: "S4", text: "CrowdStrike Falcon Next-Gen SIEM: licensing is based on ingestion volume and retention. Default retention is 7 days.", url: "https://www.crowdstrike.com/en-us/blog/falcon-next-gen-siem-top-faqs/" },
    { id: "S5", text: "Every price, GB/day figure and FTE count in this tool is a placeholder until you replace it. Nothing here is a Sophos quote or another vendor’s price list.", url: "" }
  ]
};

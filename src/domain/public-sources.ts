import { z } from "zod";
import { boardSchema, sources, type Board } from "./workspace.ts";

export type PublicSource = Board & {
  name: string;
  minutes?: number;
  template?: string;
  feed?: { url: string; format: "JSON-LD" | "JSON" | "RSS/Atom" | "Sitemap" };
};

function boards(
  provider: Board["provider"],
  names: Record<string, string>,
): PublicSource[] {
  return Object.entries(names).map(([slug, name]) => ({
    provider,
    slug,
    name,
  }));
}

export const publicSources: PublicSource[] = [
  {
    provider: "Portal",
    slug: "wipro",
    name: "Wipro",
    template: "https://careers.wipro.com/job/",
    feed: { url: "https://careers.wipro.com/sitemap.xml", format: "Sitemap" },
  },
  { provider: "SmartRecruiters", slug: "Freshworks", name: "Freshworks" },
  { provider: "SmartRecruiters", slug: "BoschGroup", name: "Bosch Group" },
  {
    provider: "Greenhouse",
    slug: "razorpaysoftwareprivatelimited",
    name: "Razorpay",
  },
  { provider: "Ashby", slug: "atlan", name: "Atlan" },
  { provider: "Workable", slug: "tiger-analytics", name: "Tiger Analytics" },
  { provider: "Recruitee", slug: "lenskartcareers", name: "Lenskart" },
  {
    provider: "Workday",
    slug: "browserstack.wd3.External",
    name: "BrowserStack",
  },
  { provider: "Lever", slug: "paytm", name: "Paytm" },
  ...boards("Greenhouse", {
    acquia: "Acquia",
    couchbaseinc: "Couchbase",
    gomotive: "Motive",
    karat: "Karat",
    adyen: "Adyen",
    agoda: "Agoda",
    airbnb: "Airbnb",
    algolia: "Algolia",
    appdirect: "AppDirect",
    appian: "Appian",
    arcesiumllc: "Arcesium",
    asana: "Asana",
    beyondtrust: "BeyondTrust",
    branch: "Branch",
    braze: "Braze",
    bswiftindia: "bswift India",
    canonical: "Canonical",
    careem: "Careem",
    cockroachlabs: "Cockroach Labs",
    commvault: "Commvault",
    connectwise: "ConnectWise",
    coursera: "Coursera",
    digicert: "DigiCert",
    digitalocean98: "DigitalOcean",
    doordashindia: "DoorDash",
    dropbox: "Dropbox",
    dunnhumby: "dunnhumby",
    elastic: "Elastic",
    eventbriteinc: "Eventbrite",
    fanaticsinc: "Fanatics",
    figma: "Figma",
    fireblocks: "Fireblocks",
    fivetran: "Fivetran",
    gitlab: "GitLab",
    godaddy: "GoDaddy",
    grafanalabs: "Grafana Labs",
    groww: "Groww",
    harnessinc: "Harness",
    highradius: "HighRadius",
    hubspotjobs: "HubSpot",
    hudlindia: "Hudl India",
    impact: "impact.com",
    jumio: "Jumio",
    lookoutinc: "Lookout",
    mixpanel: "Mixpanel",
    newrelic: "New Relic",
    onetrust: "OneTrust",
    payoneer: "Payoneer",
    pinterest: "Pinterest",
    pubmatic: "PubMatic",
    qualtrics: "Qualtrics",
    reddit: "Reddit",
    samsara: "Samsara",
    sendbird: "Sendbird",
    sentinellabs: "SentinelOne",
    smartsheet: "Smartsheet",
    sumologic: "Sumo Logic",
    toast: "Toast",
    tripadvisor: "Tripadvisor",
    truecaller: "Truecaller",
    udemy: "Udemy",
    varicent: "Varicent",
    verifone: "Verifone",
    workato: "Workato",
    zetaglobal: "Zeta Global",
  }),
  ...boards("Ashby", {
    anyscale: "Anyscale",
    gainsight: "Gainsight",
    hackerone: "HackerOne",
    poshmark: "Poshmark",
    scaler: "Scaler",
    "thought-machine": "Thought Machine",
    verint: "Verint",
    airwallex: "Airwallex",
    amagistechcareers: "Amagi",
    amplitude: "Amplitude",
    circle: "Circle",
    clickhouse: "ClickHouse",
    cursor: "Cursor",
    deliveroo: "Deliveroo",
    docker: "Docker",
    G2: "G2",
    oaknorth: "OakNorth",
    openai: "OpenAI",
    plaid: "Plaid",
    Quora: "Quora",
    snowflake: "Snowflake",
    Snyk: "Snyk",
    surveymonkey: "SurveyMonkey",
    tekion: "Tekion",
    thoughtworks: "Thoughtworks",
    uipath: "UiPath",
    Workhuman: "Workhuman",
    xero: "Xero",
  }),
  ...boards("Lever", {
    binance: "Binance",
    coupa: "Coupa",
    cred: "CRED",
    jumpcloud: "JumpCloud",
    meesho: "Meesho",
    mindtickle: "Mindtickle",
    paytmpayments: "Paytm Payments",
    payugpo: "PayU",
    pocketfm: "Pocket FM",
    porter: "Porter",
    sonatype: "Sonatype",
    veeva: "Veeva",
    zeta: "Zeta",
  }),
  ...boards("SmartRecruiters", {
    AbbVie: "AbbVie",
    Dreamztech: "Dreamztech",
    Entain: "Entain",
    KPMGDeliveryNetworkSFSR: "KPMG Delivery Network",
    KalturaInc: "Kaltura, Inc.",
    aristanetworks: "Arista Networks",
    AutomationAnywhere1: "Automation Anywhere",
    CapgeminiFSSBU: "Capgemini",
    cars24: "CARS24",
    CognizantTechnologies2: "Cognizant",
    continental: "Continental",
    endava: "Endava",
    EPAMSystems2: "EPAM",
    Eurofins: "Eurofins",
    experian: "Experian",
    Flywire1: "Flywire",
    Grab: "Grab",
    HitachiSolutions: "Hitachi Solutions",
    ImpelsysIndiaPrivateLimited: "Impelsys",
    nagarro1: "Nagarro",
    NielsenIQ: "NielsenIQ",
    Refyne: "Refyne",
    ServiceNow: "ServiceNow",
    SopraSteria1: "Sopra Steria",
    "T-SystemsICTIndiaPvtLtd1": "T-Systems India",
    uber: "Uber",
    Wayfair: "Wayfair",
    westerndigital: "Western Digital",
    Wise: "Wise",
    zomato1: "Zomato",
  }),
  ...boards("Workable", { "mercari-india": "Mercari India", knorex: "KNOREX" }),
  ...boards("Workday", {
    "adobe.wd5.external_experienced": "Adobe",
    "aptiv.wd5.APTIV_CAREERS": "Aptiv",
    "astrazeneca.wd3.Careers": "AstraZeneca",
    "autodesk.wd1.Ext": "Autodesk",
    "bakerhughes.wd5.BakerHughes": "Baker Hughes",
    "barclays.wd3.External_Career_Site_Barclays": "Barclays",
    "blackrock.wd1.BlackRock_Professional": "BlackRock",
    "broadcom.wd1.External_Career": "Broadcom",
    "calix.wd1.External": "Calix",
    "ciena.wd5.Careers": "Ciena",
    "cisco.wd5.Cisco_Careers": "Cisco",
    "cloudera.wd5.External_Career": "Cloudera",
    "crowdstrike.wd5.crowdstrikecareers": "CrowdStrike",
    "db.wd3.DBWebsite": "Deutsche Bank",
    "factset.wd108.FactSetCareers": "FactSet",
    "ffive.wd5.f5jobs": "F5",
    "fiserv.wd5.EXT": "Fiserv",
    "fractal.wd1.Careers": "Fractal",
    "gartner.wd5.EXT": "Gartner",
    "gehc.wd5.GEHC_ExternalSite": "GE HealthCare",
    "genesys.wd1.Genesys": "Genesys",
    "genpact.wd108.External_Careers": "Genpact",
    "globalfoundries.wd1.External": "GlobalFoundries",
    "hpinc.wd5.HPINC": "HP",
    "intel.wd1.External": "Intel",
    "iqvia.wd1.IQVIA": "IQVIA",
    "jll.wd1.jllcareers": "JLL",
    "kyndryl.wd5.KyndrylProfessionalCareers": "Kyndryl",
    "logitech.wd5.Logitech": "Logitech",
    "maersk.wd3.Maersk_Careers": "Maersk",
    "mastercard.wd1.CorporateCareers": "Mastercard",
    "medtronic.wd1.MedtronicCareers": "Medtronic",
    "mimecast.wd5.Mimecast-Careers": "Mimecast",
    "monotype.wd1.Monotype": "Monotype",
    "motorolasolutions.wd5.Careers": "Motorola Solutions",
    "ms.wd5.External": "Morgan Stanley",
    "nasdaq.wd1.Global_External_Site": "Nasdaq",
    "novartis.wd3.Novartis_Careers": "Novartis",
    "nttlimited.wd3.NTT_Careers": "NTT DATA",
    "nvidia.wd5.NVIDIAExternalCareerSite": "NVIDIA",
    "onehealthineers.wd3.SHSJB": "Siemens Healthineers",
    "paypal.wd1.jobs": "PayPal",
    "pluralsight.wd1.Careers": "Pluralsight",
    "rackspace.wd1.External": "Rackspace",
    "redhat.wd5.Jobs": "Red Hat",
    "roche.wd3.roche-ext": "Roche",
    "sanofi.wd3.SanofiCareers": "Sanofi",
    "shell.wd3.ShellCareers": "Shell",
    "sprinklr.wd1.careers": "Sprinklr",
    "sunlife.wd3.Experienced": "Sun Life",
    "target.wd5.targetcareers": "Target",
    "telstra.wd3.Telstra_Careers": "Telstra",
    "thomsonreuters.wd5.External_Career_Site": "Thomson Reuters",
    "transunion.wd5.TransUnion": "TransUnion",
    "visa.wd5.Visa": "Visa",
    "walmart.wd504.WalmartExternal": "Walmart",
    "wf.wd1.WellsFargoJobs": "Wells Fargo",
    "wk.wd3.External": "Wolters Kluwer",
    "workday.wd5.Workday": "Workday",
    "zendesk.wd1.zendesk": "Zendesk",
  }),
];

export const sourceKey = (board: Board) => `${board.provider}:${board.slug}`;
const directory = new Map(
  publicSources.map((board) => [sourceKey(board), board]),
);
export const sourceFor = (key?: string) =>
  key ? directory.get(key) : undefined;

export const registeredSource = z
  .strictObject({
    provider: z.enum(sources),
    slug: boardSchema.shape.slug,
    name: z
      .string()
      .trim()
      .min(1)
      .max(80)
      .regex(/^[^@\r\n<>]+$/),
  })
  .refine(
    (value) =>
      boardSchema.safeParse(value).success &&
      !["__proto__", "constructor", "prototype"].includes(value.slug),
  );

export function registerSource(source: z.infer<typeof registeredSource>) {
  const key = sourceKey(source);
  const known = directory.get(key);
  if (known) return known.name === source.name;
  directory.set(key, source);
  return true;
}

const greenhouseLinks: Record<string, string> = {
  airbnb: "https://careers.airbnb.com/positions/{id}?gh_jid={id}",
  asana: "https://www.asana.com/jobs/apply/{id}?gh_jid={id}",
  careem: "https://boards.greenhouse.io/careem/jobs/{id}?gh_jid={id}",
  cockroachlabs: "https://www.cockroachlabs.com/careers/job/?gh_jid={id}",
  digicert: "https://www.digicert.com/careers/?gh_jid={id}",
  digitalocean98:
    "https://www.digitalocean.com/careers/position/apply/?gh_jid={id}",
  dropbox: "https://jobs.dropbox.com/listing/{id}?gh_jid={id}",
  elastic: "https://jobs.elastic.co/jobs?gh_jid={id}",
  figma: "https://boards.greenhouse.io/figma/jobs/{id}?gh_jid={id}",
  fireblocks: "https://www.fireblocks.com/careers/position?gh_jid={id}",
  fivetran: "https://www.fivetran.com/careers/job?gh_jid={id}",
  godaddy: "https://careers.godaddy/jobs?gh_jid={id}",
  groww: "https://job-boards.eu.greenhouse.io/groww/jobs/{id}",
  harnessinc: "https://www.harness.io/company/jobs/apply?gh_jid={id}",
  highradius: "https://www.highradius.com/about/careers-list/?gh_jid={id}",
  hubspotjobs: "https://careers.hubspot.com/en/jobs/{id}?gh_jid={id}",
  payoneer: "https://www.payoneer.com/careers/position/{id}/?gh_jid={id}",
  pinterest: "https://www.pinterestcareers.com/jobs/?gh_jid={id}",
  pubmatic: "https://pubmatic.com/job/?gh_jid={id}",
  qualtrics: "https://www.qualtrics.com/careers/us/en/job/{id}?gh_jid={id}",
  samsara: "https://www.samsara.com/company/careers/roles/{id}?gh_jid={id}",
  sendbird: "https://sendbird.com/careers?gh_jid={id}",
  sentinellabs: "https://www.sentinelone.com/jobs/?gh_jid={id}",
  toast: "https://careers.toasttab.com/jobs?gh_jid={id}",
  workato: "https://www.workato.com/careers?gh_jid={id}",
};

const ashbyPaths: Record<string, string> = {
  Quora: "quora",
  tekion: "Tekion",
  Workhuman: "workhuman",
};

export function sourceUrl(board: PublicSource, id: string) {
  if (!boardSchema.safeParse(board).success) return;
  const { provider, slug } = board;
  if (provider === "Workday") {
    if (!/^\/job\/(?:[\w+~-]+\/){0,5}[\w+~-]{1,400}$/.test(id)) return;
    const [tenant, region, site] = slug.split(".");
    return `https://${tenant}.${region}.myworkdayjobs.com/${site}${id}`;
  }
  if (provider === "Portal") {
    if (!board.template || !URL.canParse(id)) return;
    const link = new URL(id);
    if (
      board.feed?.format === "Sitemap" &&
      (link.search ||
        !/^\/job\/[\w+%()~-]+\/\d+(?:-en_US)?\/$/.test(link.pathname) ||
        /%2f|%5c|%2e/i.test(link.pathname))
    )
      return;
    if (
      link.protocol !== "https:" ||
      link.username ||
      link.password ||
      link.port ||
      link.hash ||
      !link.href.startsWith(board.template) ||
      link.href === board.template
    )
      return;
    return link.href;
  }
  if (!/^[\w-]{1,100}$/.test(id)) return;
  switch (provider) {
    case "SmartRecruiters":
      return /^\d+$/.test(id)
        ? `https://jobs.smartrecruiters.com/${slug}/${id}`
        : undefined;
    case "Lever":
      return `https://jobs.lever.co/${slug}/${id}`;
    case "Ashby":
      return `https://jobs.ashbyhq.com/${ashbyPaths[slug] ?? slug}/${id}`;
    case "Greenhouse":
      if (!/^\d+$/.test(id)) return;
      return (
        (board.template ?? greenhouseLinks[slug])?.replaceAll("{id}", id) ??
        `https://job-boards.greenhouse.io/${slug}/jobs/${id}`
      );
    case "Recruitee":
      return `https://${slug}.recruitee.com/o/${id}`;
    case "Workable":
      return `https://apply.workable.com/${slug}/j/${id}/`;
  }
}

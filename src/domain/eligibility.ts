import type { Listing } from "./workspace.ts";

const india =
  /\b(?:india|bengaluru|bangalore|hyderabad|gurugram|gurgaon|delhi|noida|pune|chennai|mumbai|kolkata|kochi|ahmedabad|coimbatore|chandigarh|thiruvananthapuram|trivandrum|mysuru|mysore|jaipur|indore|goa|bhubaneswar|nagpur|navi mumbai|surat|lucknow|visakhapatnam|vadodara|kerala|telangana|karnataka|tamil nadu|maharashtra|west bengal|gujarat|uttar pradesh)\b/i;

export function indiaEligibility(location: string, description: string) {
  const text = `${location}\n${description}`;
  if (
    /\b(?:excluding|except|not (?:available|open|eligible) (?:in|to|from)) (?:candidates (?:in|from) )?india\b|\b(?:usa?|united states|uk|eu|canada|europe)[ -]only\b|\bmust (?:be based|reside|live) in (?:the )?(?:usa?|uk|united states|europe|canada)\b/i.test(
      text,
    )
  )
    return "excluded";
  if (
    /\b(?:Indianapolis|Indiana|United States|USA)\b/i.test(location) &&
    !india.test(location)
  )
    return "excluded";
  if (
    india.test(location) ||
    /\b(?:Andhra Pradesh|Arunachal Pradesh|Assam|Bihar|Chhattisgarh|Haryana|Himachal Pradesh|Jharkhand|Madhya Pradesh|Manipur|Meghalaya|Mizoram|Nagaland|Odisha|Punjab, India|Rajasthan|Sikkim|Tripura|Uttarakhand|Puducherry|Ladakh|Jammu|Kashmir|Lakshadweep|Andaman|Daman and Diu|Dadra and Nagar Haveli|Mohali|Mangaluru|Mangalore|Thane|Gandhinagar|Faridabad|Ghaziabad|Kochi|Cochin|Trichy|Tiruchirappalli|Madurai|Kozhikode|Calicut|Ernakulam|Nashik|Navi Mumbai|Bhopal|Raipur|Dehradun|Jodhpur|Kanpur|Patna|Guwahati|Ranchi|Warangal|Vijayawada|Vizag|Bhubaneshwar|Chandigarh|Delhi NCR)\b/i.test(
      location,
    ) ||
    /(?:^|[,;|\s-])(?:IN|IND)(?:$|[,;|])/.test(location.trim())
  )
    return "eligible";
  if (
    /\b(?:remote|anywhere|worldwide|global|apac)\b/i.test(location) ||
    !location.trim()
  ) {
    if (
      /\b(?:usa?|united states|uk|eu|canada|europe|north america|latam|emea|australia|united kingdom|germany|singapore|france|japan)\b/i.test(
        location,
      )
    )
      return "excluded";
    if (
      /\b(?:remote (?:within|in|from|across)|open to (?:applicants|candidates) (?:based )?(?:in|from)|work (?:remotely )?from|must (?:be based|reside|live) in|hiring (?:in|across)) india\b|\bremote\s*[-:(]\s*india\b/i.test(
        description,
      )
    )
      return "eligible";
    return "unconfirmed";
  }
  return location.trim() ? "excluded" : "unconfirmed";
}

const technical =
  /\b(?:software|developer|development engineer|engineering|engineer|technology|technical|tech|programmer|devops|SDE\d?|SWE|SRE|QA|testing|automation|web|mobile|android|ios|full[ -]?stack|back[ -]?end|front[ -]?end|cloud|cyber(?:security)?|security|SOC|SIEM|network|systems?|platform|computer science|data|analytics|business analyst|product|UX|UI|design systems|machine learning|AI|ML|NLP|LLMs?|research scientist|hardware|embedded|semiconductor|VLSI|electronics|robotics|infrastructure|IT support|SQL|Python|JavaScript|React|Linux)\b/i;
const technicalWork =
  /\b(?:Python|JavaScript|TypeScript|Java|SQL|Linux|networking|cloud computing|cybersecurity|computer science|machine learning|software development|data (?:science|analytics|engineering)|product (?:design|management)|user research|develop(?:ing)? (?:code|apps?|apis?|software)|(?:build|test|maintain|design|implement|debug)(?:ing)? (?:\w+ ){0,3}(?:software|applications?|APIs?|websites?|models?|pipelines?|infrastructure|features|firmware))\b/i;
export const techFamilies = [
  "Software",
  "Data & AI",
  "Security",
  "Cloud & IT",
  "QA & testing",
  "Hardware",
  "Product & design",
] as const;
export type TechFamily = (typeof techFamilies)[number];

const families: [TechFamily, RegExp][] = [
  [
    "Security",
    /\b(?:cyber(?:[ -]?security)?|information security|infosec|appsec|devsecops|soc analyst|siem|security (?:analyst|researcher|engineer|consultant|architect|operations)|threat (?:intelligence|research)|identity and access)\b/i,
  ],
  [
    "Data & AI",
    /\b(?:data (?:engineer\w*|science|scientist|analy\w+|architect|intern|platform|management)|analytics|machine learning|artificial intelligence|AI|ML|MLOps|NLP|LLMs?|generative AI|GenAI|computer vision|business intelligence|power bi|ETL|research scientist)\b/i,
  ],
  [
    "Hardware",
    /\b(?:hardware|embedded|firmware|VLSI|ASIC|FPGA|electronics|semiconductor|RTL|silicon|robotics|chip design)\b/i,
  ],
  [
    "QA & testing",
    /\b(?:QA|SDET|quality assurance|test automation|automation engineer|test engineer|software testing)\b/i,
  ],
  [
    "Cloud & IT",
    /\b(?:devops|SRE|site reliability|cloud|network(?:ing)?|systems? (?:admin\w*|engineer|architect)|platform engineer|infrastructure engineer|DBA|database|IT (?:support|operations|engineer|specialist|service)|technical support|application support|help[ -]?desk|sysadmin|linux|SAP|salesforce|servicenow)\b/i,
  ],
  [
    "Product & design",
    /\b(?:UX|UI|user experience|user research|product (?:design\w*|manag\w*|analyst|intern)|design systems|technical program)\b/i,
  ],
  [
    "Software",
    /\b(?:software|developer|programmer|SDE\d?|SWE|web|mobile (?:app|engineer)|android|ios|full[ -]?stack|back[ -]?end|front[ -]?end|solutions? (?:architect|engineer)|application engineer|technology analyst|engineering (?:lead|manager|intern)|head of engineering|cto|python|java|javascript|typescript|react|golang|dotnet|SQL)\b/i,
  ],
];

export function techFamily(title: string, description = "", team = "") {
  if (
    /\b(?:recruit\w*|talent acquisition|human resources|HR|people operations|non[ -]?tech\w*|physical security|security guard|account executive|sales (?:executive|manager)|marketing manager|data entry|business development)\b/i.test(
      title,
    )
  )
    return;
  const match = (text: string) =>
    families.find(([, pattern]) => pattern.test(text))?.[0];
  const direct = match(title.replace(/embedded (?:finance|financial)/i, ""));
  if (
    direct === "QA & testing" &&
    /\b(?:hardlines|softlines|textiles?|manufacturing|pharma|laboratory|incoming|in coming|homesoft|supplier quality)\b/i.test(
      title,
    )
  )
    return;
  if (direct) return direct;
  if (
    /\b(?:accounting|financial crimes|payroll|monetization operations|sales|marketing|procurement|collections|compensation)\b/i.test(
      title,
    )
  )
    return;
  if (
    !/\b(?:engineer\w*|analyst|architect|consultant|technical|technology|intern|trainee|apprentice|associate|specialist|scientist|researcher|designer)\b/i.test(
      title,
    )
  )
    return;
  const duties = description.split(
    /equal opportunity|about (?:us|the company)|our company/i,
  )[0];
  if (!technicalWork.test(duties)) return;
  return match(team) ?? match(duties) ?? "Software";
}

export function experienceBand(title: string, description: string) {
  if (
    /\b(?:senior|sr\.?|lead|staff|principal|director|head of|vp|architect|manager|III|IV)\b/i.test(
      title,
    )
  )
    return "Senior";
  if (
    /\b(?:mid[ -]level|experienced|engineer II|SDE[ -]?2)\b/i.test(title) ||
    /\b(?:[3-9]|[1-9]\d)\+?\s*(?:years?|yrs?)\s+(?:of )?(?:(?:relevant|industry|professional|work|prior) )?experience\b/i.test(
      description,
    )
  )
    return "Experienced";
}

export function earlyCareer(job: Listing) {
  if (
    /\b(?:recruit(?:ment|er|ing)|people (?:operations|support)|talent (?:mobility|acquisition)|HR|human resources|non[ -]technical|physical security|security guard)\b/i.test(
      job.title,
    )
  )
    return;
  if (
    /\b(?:senior|sr\.?|lead|staff|principal|director|head of|vp|architect|manager [23]|[Ii]{3,4})\b/i.test(
      job.title,
    )
  )
    return;
  if (
    /\b(?:[3-9]|[1-9]\d)\+?\s*(?:years?|yrs?)\s+(?:of )?(?:(?:relevant|industry|professional|work|prior) )?experience\b/i.test(
      job.description.replace(
        /\d+\s*(?:-|to|\u2013)\s*\d+/gi,
        (range) => range.split(/\D/)[0],
      ),
    )
  )
    return;
  const intern =
    job.type === "Internship" ||
    /\b(?:interns?|internships?|apprentice(?:ship)?|co-op)\b/i.test(
      job.title,
    ) ||
    /\b(?:this|an|paid|summer) internship\b/i.test(job.description);
  const graduate =
    job.type === "Graduate" ||
    /\b(?:trainee|fresher[s]?|grad(?:uate)?s?|entry[ -]level|early[ -]career|campus|junior|engineer (?:i|1)|sde[ -]?1|associate (?:engineer|analyst|developer))\b/i.test(
      job.title,
    ) ||
    /\b(?:freshers?|new grad(?:uate)?s?|recent graduates?|entry[ -]level|early[ -]career|graduating (?:in )?20\d\d|no (?:prior )?(?:work )?experience (?:needed|required)|[01]\s*(?:-|to|\u2013)\s*[12]\s*(?:years?|yrs?)|0\+?\s*(?:years?|yrs?))\b/i.test(
      job.description,
    );
  const subject = job.description.split(/equal opportunity/i)[0];
  if (
    (!intern && !graduate) ||
    (!technical.test(job.title) && !technicalWork.test(subject))
  )
    return;
  if (
    /\b(?:sales|marketing|finance)\b/i.test(job.title) &&
    !technical.test(job.title)
  )
    return;
  return intern ? "Internship" : "Graduate";
}

export const securityTie = (title: string) =>
  Number(
    /\b(?:cyber(?:security)?|security|soc|infosec|threat|appsec)\b/i.test(
      title,
    ),
  );

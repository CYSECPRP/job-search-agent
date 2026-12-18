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
    india.test(location) ||
    /(?:^|[,;|\s-])IN(?:$|[,;|])/.test(location.trim())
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

const india =
  /\b(?:india|bengaluru|bangalore|hyderabad|gurugram|gurgaon|delhi|noida|pune|chennai|mumbai|kolkata|kochi|ahmedabad)\b/i;

export function indiaEligibility(location: string, description: string) {
  const text = `${location}\n${description}`;
  if (
    /\b(?:excluding|except|not (?:available|open) (?:in|to)) (?:candidates (?:in|from) )?india\b|\b(?:usa?|united states|uk|eu|canada|europe)[ -]only\b/i.test(
      text,
    )
  )
    return "excluded";
  if (india.test(location)) return "eligible";
  if (/\b(?:remote|anywhere|worldwide|global)\b/i.test(location)) {
    if (
      /\b(?:usa?|united states|uk|eu|canada|europe|north america|latam|emea|australia|united kingdom|germany|singapore|france|japan)\b/i.test(
        location,
      )
    )
      return "excluded";
    if (
      /\b(?:remote (?:within|in|from)|open to (?:applicants|candidates) (?:in|from)|work from) india\b/i.test(
        description,
      )
    )
      return "eligible";
    return "unconfirmed";
  }
  return location.trim() ? "excluded" : "unconfirmed";
}

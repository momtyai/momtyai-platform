// Home merchandising is a small curated set of active departments, not a popularity claim.
// Only live catalog listings are used for the actual Daily Picks feed.
export const featuredDepartments = [
  {key:'newborn',image:'/assets/sample-swaddle.webp'},
  {key:'feeding',image:'/assets/sample-bowl.webp'},
  {key:'clothing',image:'/assets/sample-bibs.webp'},
  {key:'care',image:'/assets/sample-towel.webp'}
];
export function visibleFeaturedDepartments(taxonomy, departments) {
  if (!Array.isArray(taxonomy)) return [];
  return featuredDepartments.flatMap(feature => {
    const department = departments.find(item => item.key === feature.key);
    return department && taxonomy.some(row => row.department === feature.key)
      ? [{...feature, ...department}] : [];
  });
}
// The address editor may return only to the bag or a single product route.
// Never accept an external URL, a query string, or a redirect chain.
export function addressReturnPath(value) {
  return typeof value === 'string' && (value === '/bag' || /^\/product\/[a-f0-9-]+$/i.test(value)) ? value : '';
}

// Share-ownership tests, checked on 30 December 2026. Shares only: every law here has other tests too, such as votes
// or the power to appoint directors. `method` is "law" when the law itself says how to count shares held through
// companies, and "assumed" when we multiply along each chain because the text we read does not say.
// `code` must match the country numbers in contract/src/lib.rs.
export const COUNTRIES = {
  NG: { code: 0, name: 'Nigeria', limitBps: 500, inclusive: true, rule: 0, method: 'assumed', law: 'Companies and Allied Matters Act 2020, sections 119 and 868', url: 'https://bor.cac.gov.ng/' },
  IN: { code: 1, name: 'India', limitBps: 1000, inclusive: true, rule: 1, method: 'law', law: 'Significant Beneficial Owners Rules 2018, rule 2(1)(h)', url: 'https://indiankanoon.org/doc/4777795/' },
  TR: { code: 2, name: 'Turkey', limitBps: 2500, inclusive: false, rule: 0, method: 'assumed', law: 'Tax Procedure Law General Communiqué 529', url: 'https://gun.av.tr/insights/updates/declaration-of-ultimate-beneficial-ownership-in-turkey' },
  BR: { code: 3, name: 'Brazil', limitBps: 2500, inclusive: false, rule: 0, method: 'assumed', law: 'IN RFB 2.119/2022, Article 53', url: 'https://www.legisweb.com.br/legislacao/?id=439318' },
};

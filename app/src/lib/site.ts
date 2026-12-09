// Where things stand on the site, as addresses.

/**
 * The site's root, as seen from the Studio's page, which stands one folder down from it: the
 * still, the mark and the sleepers' files are kept at the root, where every page finds them. A
 * relative address, so that the site works at a domain's root and in a folder of one alike.
 */
export const SITE = '../';

/** Where the project's code is kept, and where a problem with the site is reported: both lead out of the site. */
export const SOURCE = 'https://github.com/collinsadi/remulator';
export const REPORT = `${SOURCE}/issues/new/choose`;

/** What the site is made with, the credit each thing is owed and the licences in full: one file, at the site's root. */
export const LICENCES = `${SITE}licences.txt`;

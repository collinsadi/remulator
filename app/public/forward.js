// A link to a night that was given out while the Studio stood at the site's root still opens that
// night: it is sent on to where the Studio stands now, before anything of this page is drawn.
/* global location */
if (location.hash.startsWith('#night=')) location.replace(`./studio/${location.hash}`);

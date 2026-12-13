// The look page: the rat's cage where the address asks for it, and otherwise a built asset.
void (new URLSearchParams(location.search).has('cage') ? import('./cage') : import('./main'));

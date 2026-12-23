var BASE_DOMAIN='zenda.name.ng';
function schoolLink(code){
  var h=location.hostname.toLowerCase();
  if(h===BASE_DOMAIN||h.slice(-(BASE_DOMAIN.length+1))==='.'+BASE_DOMAIN)return 'https://'+code+'.'+BASE_DOMAIN;
  return location.origin+'/?s='+code;
}

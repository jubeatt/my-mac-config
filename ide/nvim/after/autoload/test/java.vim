" mvnw comes first so multi-module repos run from the top, not from the module's pom.xml.
function! test#java#list_root_markers() abort
  return ['mvnw', 'pom.xml']
endfunction

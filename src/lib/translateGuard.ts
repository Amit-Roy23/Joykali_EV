/**
 * Chrome's "Translate this page" (used by staff who read the app in Bengali) swaps the page's
 * text for its own <font> pieces. When React later removes or inserts next to a piece of text
 * that Translate already took out, the browser throws ("Failed to execute 'removeChild' /
 * 'insertBefore' on 'Node'") and the whole screen fails with "This screen could not open".
 *
 * This runs before the app starts and makes those two calls tolerant: a node that is no longer
 * where React expects it is skipped (remove) or placed next to Translate's wrapper (insert)
 * instead of crashing. Without Translate, nothing changes.
 */
export const TRANSLATE_GUARD = `(function(){try{
if(typeof Node!=="function"||!Node.prototype||Node.prototype.__jkGuard)return;
var P=Node.prototype,rc=P.removeChild,ib=P.insertBefore;P.__jkGuard=1;
P.removeChild=function(c){if(c&&c.parentNode!==this){if(c.parentNode&&this.contains(c))return rc.call(c.parentNode,c);return c;}return rc.apply(this,arguments);};
P.insertBefore=function(n,r){if(r&&r.parentNode!==this){var a=r;while(a&&a.parentNode!==this)a=a.parentNode;return ib.call(this,n,a||null);}return ib.apply(this,arguments);};
}catch(e){}})();`;

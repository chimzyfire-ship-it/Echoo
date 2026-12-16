export const TRAILER_ORIGIN = 'https://com.echoocity.mobile';

export function trailerId(value: unknown): string | null {
  return typeof value === 'string' && /^[A-Za-z0-9_-]{11}$/.test(value) ? value : null;
}

export function trailerDocument(value: unknown): string | null {
  const id = trailerId(value);
  if (!id) return null;
  return `<!doctype html><html><head><meta name="viewport" content="width=device-width,initial-scale=1,maximum-scale=1"><meta name="referrer" content="strict-origin-when-cross-origin"><style>html,body,#player{margin:0;width:100%;height:100%;background:#000;overflow:hidden}</style></head><body><div id="player"></div><script>
var player;
function send(type,code){window.ReactNativeWebView&&window.ReactNativeWebView.postMessage(JSON.stringify({type:type,code:code}));}
function onYouTubeIframeAPIReady(){player=new YT.Player('player',{width:'100%',height:'100%',videoId:'${id}',playerVars:{playsinline:1,controls:1,fs:1,rel:0,origin:'${TRAILER_ORIGIN}'},events:{onReady:function(){send('ready');},onError:function(e){send('error',e.data);},onStateChange:function(e){send('state',e.data);}}});}
function pauseTrailer(){if(player&&player.pauseVideo)player.pauseVideo();}
document.addEventListener('visibilitychange',function(){if(document.hidden)pauseTrailer();});
</script><script src="https://www.youtube.com/iframe_api" onerror="send('error','network')"></script></body></html>`;
}

export function trailerError(code: unknown): string {
  if (Number(code) === 153) return 'YouTube could not verify the player. Try again or open YouTube.';
  if ([100, 101, 150].includes(Number(code)))
    return 'This trailer is unavailable in the embedded player. You can try it on YouTube.';
  return 'The trailer could not load. Check your connection and try again.';
}

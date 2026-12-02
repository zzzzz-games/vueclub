// VueClub: verification des commandes de la regie (ECDSA P-256). Cles PUBLIQUES seulement. Meme schema que ZZAuth de /live/direct.
var ZZ_KEYS = { pubs: [ {"crv":"P-256","ext":true,"key_ops":["verify"],"kty":"EC","x":"NPLLspW_jPSAoXGWUn7_O5MXcz-WQEpqYxMGCMsOF9g","y":"VuCv7bNTTKMTS90a7-mGIDYwSqrlznUcTYI6NBJfn3I"}, {"crv":"P-256","ext":true,"key_ops":["verify"],"kty":"EC","x":"IdoiEfxDzTq15PyfRGgcnKw7K-2J6Fr8pycBJPG_QJ4","y":"3-hYv8eb1eEVQS0ePmNG8lArIFikHSL-pFHTYETfDeI"}, {"crv":"P-256","ext":true,"key_ops":["verify"],"kty":"EC","x":"OPG5mjTJXfMlK-hAfTti2707xOn7Q39C0EoV6Qwgklw","y":"vWc5iLhO-2kRoXI7awmd2DgltkbbH-_8ueGmiuvrl1U"}, {"crv":"P-256","ext":true,"key_ops":["verify"],"kty":"EC","x":"hvrWzo2Wbd2F-640YuyHG5D_GN2b3euxhk_R6IhCYDQ","y":"1tUlCzZC-kIPfC8uDpkVnzK2NNV_q4PduHiOGPTVPiw"} ] };
var ZZAuth = (function () {
  var enc = new TextEncoder();
  function b64(buf) { var a = new Uint8Array(buf), s = ""; for (var i = 0; i < a.length; i++) s += String.fromCharCode(a[i]); return btoa(s); }
  function unb64(s) { var b = atob(s), a = new Uint8Array(b.length); for (var i = 0; i < b.length; i++) a[i] = b.charCodeAt(i); return a; }
  return {
    b64: b64, unb64: unb64,
    localOpen: function () { return new Promise(function (res, rej) { var r = indexedDB.open("zz-auth", 1); r.onupgradeneeded = function () { r.result.createObjectStore("k"); }; r.onsuccess = function () { res(r.result); }; r.onerror = function () { rej(r.error); }; }); },
    localLoad: async function () { try { var db = await ZZAuth.localOpen(); return await new Promise(function (res) { var q = db.transaction("k").objectStore("k").get("host"); q.onsuccess = function () { res(q.result || null); }; q.onerror = function () { res(null); }; }); } catch (e) { return null; } },
    localCreate: async function () {
      var kp = await crypto.subtle.generateKey({ name: "ECDSA", namedCurve: "P-256" }, false, ["sign", "verify"]);
      var pub = await crypto.subtle.exportKey("jwk", kp.publicKey), db = await ZZAuth.localOpen();
      await new Promise(function (res, rej) { var tx = db.transaction("k", "readwrite"); tx.objectStore("k").put({ priv: kp.privateKey, pub: pub }, "host"); tx.oncomplete = res; tx.onerror = function () { rej(tx.error); }; });
      return pub;
    },
    sign: async function (privKey, text) { return b64(await crypto.subtle.sign({ name: "ECDSA", hash: "SHA-256" }, privKey, enc.encode(text))); },
    verify: async function (keys, text, sigB64) {
      try {
        var pubs = (keys && keys.pubs) || [];
        for (var i = 0; i < pubs.length; i++) { try { var pk = await crypto.subtle.importKey("jwk", pubs[i], { name: "ECDSA", namedCurve: "P-256" }, false, ["verify"]); if (await crypto.subtle.verify({ name: "ECDSA", hash: "SHA-256" }, pk, unb64(sigB64), enc.encode(text))) return true; } catch (e) {} }
        return false;
      } catch (e) { return false; }
    }
  };
})();

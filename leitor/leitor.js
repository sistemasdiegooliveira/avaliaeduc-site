/*
 * AvaliaEduc — leitor de cartão com câmera ao vivo (Atualização 299). Fica no site do domínio (GitHub Pages) e é carregado
 * pelas páginas dos municípios (avaliaeductest/, juazeirodopiaui/...) com <script src="/leitor/leitor.js"></script>.
 *
 * Por que aqui: o Apps Script não libera a câmera ao vivo (getUserMedia) dentro das páginas dele. Esta página é nossa,
 * em https, e está POR FORA do sistema (que roda num quadro dentro dela), então pode abrir a câmera.
 *
 * Como funciona (mensagens entre esta página e o sistema, as duas conferem quem mandou):
 *   sistema -> aqui  { ns, tipo:'ping' }                                   aqui -> sistema { ns, tipo:'pong', versao }
 *   sistema -> aqui  { ns, tipo:'abrir', id, titulo, subtitulo, razao, lado }
 *   aqui -> sistema  { ns, tipo:'foto', id, foto: Blob }   ou   { ns, tipo:'fechou', id }
 * Esta página só abre a câmera, procura os 4 quadrados pretos dos cantos (para acender as marcas verdes), tira a foto e
 * devolve. A leitura do QR e das bolinhas continua no sistema. As medidas dos cantos (razao = largura/altura entre os centros
 * dos quadrados; lado = lado do quadrado / largura) vêm do sistema, então mudar o resto do cartão não exige mexer aqui.
 * A foto não sai do celular: vai desta página para o sistema dentro do próprio navegador.
 */
(function () {
  'use strict';
  var NS = 'avaliaeduc-leitor', VERSAO = 1;
  var ORIGEM_SISTEMA = /^https:\/\/[a-z0-9-]+\.googleusercontent\.com$/;   // páginas do Apps Script
  var VERDE = '#1C9F67', APAGADO = 'rgba(255,255,255,0.85)';

  var pedido = null;      // { id, fonte, origem, razao, lado }
  var tela = null;        // elementos do overlay
  var fluxo = null;       // MediaStream
  var analisando = false, temporizador = null, firmes = 0, ultimos = null, fotoBlob = null, fotoUrl = '';

  // ------------------------------------------------------------------ mensagens
  window.addEventListener('message', function (ev) {
    var d = ev.data;
    if (!d || d.ns !== NS || !ORIGEM_SISTEMA.test(String(ev.origin || ''))) return;
    var veioDaqui = false;
    try { veioDaqui = !!ev.source && ev.source.top === window; } catch (e) { veioDaqui = false; }
    if (!veioDaqui) return;   // só o sistema que está dentro DESTA página
    if (d.tipo === 'ping') { responder(ev.source, ev.origin, { tipo: 'pong', versao: VERSAO }); return; }
    if (d.tipo === 'abrir') {
      if (pedido) fechar(false);
      var razao = Number(d.razao), lado = Number(d.lado);
      pedido = {
        id: String(d.id || ''), fonte: ev.source, origem: ev.origin,
        razao: razao > 0.3 && razao < 1.5 ? razao : 186 / 273,
        lado: lado > 0.01 && lado < 0.3 ? lado : 12 / 186
      };
      abrir(String(d.titulo || 'Ler cartão'), String(d.subtitulo || ''));
    }
  });

  function responder(fonte, origem, msg) {
    msg.ns = NS;
    try { fonte.postMessage(msg, origem); } catch (e) { /* o sistema fechou ou recarregou */ }
  }

  // ------------------------------------------------------------------ tela
  function estilo() {
    if (document.getElementById('aeLeitorEstilo')) return;
    var s = document.createElement('style');
    s.id = 'aeLeitorEstilo';
    s.textContent = [
      '.ae-l{position:fixed;inset:0;z-index:2147483000;background:#2B3138;color:#fff;font-family:Inter,Arial,Helvetica,sans-serif;overflow:hidden;-webkit-user-select:none;user-select:none}',
      '.ae-l *{box-sizing:border-box}',
      '.ae-l video,.ae-l .ae-foto{position:absolute;inset:0;width:100%;height:100%;object-fit:cover;background:#000}',
      '.ae-l .ae-foto{object-fit:contain}',
      '.ae-topo{position:absolute;left:0;right:0;top:0;display:flex;align-items:center;gap:12px;padding:max(16px,env(safe-area-inset-top)) 16px 12px;background:linear-gradient(rgba(0,0,0,.55),rgba(0,0,0,0))}',
      '.ae-redondo{width:44px;height:44px;border-radius:22px;border:0;background:rgba(255,255,255,.16);color:#fff;display:flex;align-items:center;justify-content:center;flex:none;cursor:pointer}',
      '.ae-titulo{font-weight:600;font-size:17px}.ae-sub{font-size:13px;color:rgba(255,255,255,.8);margin-top:2px}',
      '.ae-moldura{position:absolute;border:1.5px dashed rgba(255,255,255,.35);border-radius:6px;pointer-events:none}',
      '.ae-canto{position:absolute;width:48px;height:48px;border:0 solid ' + APAGADO + ';pointer-events:none;transition:border-color .15s}',
      '.ae-baixo{position:absolute;left:0;right:0;bottom:0;padding:10px 20px max(14px,env(safe-area-inset-bottom));display:flex;flex-direction:column;align-items:center;gap:8px;text-align:center;background:linear-gradient(rgba(0,0,0,0),rgba(0,0,0,.6) 30%)}',
      // Atualização 300: o aviso fica no meio da moldura (antes ficava embaixo e roubava espaço da moldura).
      '.ae-aviso{position:absolute;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:8px;text-align:center;pointer-events:none}',
      '.ae-pilula{padding:9px 16px;border-radius:20px;background:rgba(255,255,255,.95);color:#183357;font-weight:600;font-size:15px;box-shadow:0 2px 8px rgba(0,0,0,.25)}',
      '.ae-pilula.ok{background:' + VERDE + ';color:#fff}',
      '.ae-ajuda{font-size:13px;line-height:18px;color:#fff;max-width:280px;padding:6px 10px;border-radius:10px;background:rgba(0,0,0,.55)}',
      '.ae-barra{width:140px;height:6px;border-radius:3px;background:rgba(0,0,0,.35);visibility:hidden}.ae-barra i{display:block;height:6px;border-radius:3px;background:' + VERDE + ';width:0;transition:width .2s}',
      '.ae-botoes{display:flex;justify-content:space-around;align-items:center;width:100%;max-width:400px}',
      '.ae-acao{width:76px;display:flex;flex-direction:column;align-items:center;gap:6px;background:none;border:0;color:#fff;font-size:12px;cursor:pointer;font-family:inherit}',
      '.ae-acao span{width:48px;height:48px;border-radius:24px;background:rgba(255,255,255,.16);display:flex;align-items:center;justify-content:center}',
      '.ae-acao.ligada span{background:#fff;color:#183357}',
      '.ae-disparo{width:70px;height:70px;border-radius:35px;flex:none;border:5px solid #fff;background:rgba(255,255,255,.25);cursor:pointer}.ae-disparo.ok{background:' + VERDE + '}',
      '.ae-linha{display:flex;align-items:center;gap:10px;font-size:14px;line-height:20px;text-align:left;max-width:380px}',
      '.ae-check{width:28px;height:28px;flex:none;border-radius:14px;background:' + VERDE + ';display:flex;align-items:center;justify-content:center}',
      '.ae-par{display:flex;gap:12px;width:100%;max-width:380px;margin-top:12px}',
      '.ae-btn{flex:1;height:52px;border-radius:10px;border:0;font-size:16px;font-weight:600;cursor:pointer;font-family:inherit}',
      '.ae-btn.sec{background:transparent;color:#fff;border:1.5px solid rgba(255,255,255,.6)}.ae-btn.pri{background:' + VERDE + ';color:#fff}',
      '.ae-erro{position:absolute;inset:0;background:#F5F6F8;color:#1F2933;display:flex;flex-direction:column;align-items:center;justify-content:center;padding:28px;text-align:center;gap:14px}',
      '.ae-erro h2{margin:6px 0 0;font-size:22px;color:#183357}.ae-erro p{margin:0;font-size:15px;line-height:22px;color:#5B6472;max-width:340px}',
      '.ae-erro .ae-btn{flex:none;width:100%;max-width:340px}.ae-erro .pri2{background:#183357;color:#fff}.ae-erro .sec2{background:#fff;color:#183357;border:1.5px solid #E1E4E9}',
      '.ae-erro a{color:#0F7A72;font-weight:600;font-size:15px;cursor:pointer;margin-top:6px}',
      '.ae-oculto{display:none!important}'
    ].join('\n');
    document.head.appendChild(s);
  }

  var IC = {
    x: '<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18"/></svg>',
    galeria: '<svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="3" y="4" width="18" height="16" rx="2"/><circle cx="9" cy="10" r="2"/><path d="M21 16l-5-5-9 9"/></svg>',
    lanterna: '<svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M8 2h8l-1 6H9z"/><path d="M9 8h6v13H9z"/><path d="M12 13v3"/></svg>',
    check: '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="#fff" stroke-width="3" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M5 12l5 5 9-10"/></svg>',
    semCamera: '<svg width="40" height="40" viewBox="0 0 24 24" fill="none" stroke="#0F7A72" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3 3l18 18"/><path d="M9 5h6l2 3h2a2 2 0 0 1 2 2v7"/><path d="M17.5 19H5a2 2 0 0 1-2-2v-7a2 2 0 0 1 2-2h1"/><path d="M9.5 10.5a3 3 0 0 0 4 4"/></svg>'
  };

  function el(tag, cls, html) {
    var e = document.createElement(tag);
    if (cls) e.className = cls;
    if (html) e.innerHTML = html;
    return e;
  }
  function botao(cls, html, rotulo, acao) {
    var b = el('button', cls, html);
    b.type = 'button';
    if (rotulo) b.setAttribute('aria-label', rotulo);
    b.addEventListener('click', acao);
    return b;
  }
  function texto(e, t) { e.textContent = t; return e; }

  function montar(titulo, subtitulo) {
    estilo();
    var raiz = el('div', 'ae-l');
    raiz.setAttribute('role', 'dialog'); raiz.setAttribute('aria-modal', 'true'); raiz.setAttribute('aria-label', 'Ler cartão com a câmera');
    var video = el('video'); video.setAttribute('playsinline', ''); video.muted = true; video.autoplay = true;
    var foto = el('img', 'ae-foto ae-oculto'); foto.alt = 'Foto do cartão';
    var moldura = el('div', 'ae-moldura');
    var cantos = [0, 1, 2, 3].map(function () { return el('div', 'ae-canto'); });

    var topo = el('div', 'ae-topo');
    topo.appendChild(botao('ae-redondo', IC.x, 'Fechar e voltar ao lançamento', function () { fechar(true); }));
    var cab = el('div'); cab.appendChild(texto(el('div', 'ae-titulo'), titulo));
    if (subtitulo) cab.appendChild(texto(el('div', 'ae-sub'), subtitulo));
    topo.appendChild(cab);

    // painel da câmera
    var baixo = el('div', 'ae-baixo');
    var pilula = el('div', 'ae-pilula'), ajuda = el('div', 'ae-ajuda'), barra = el('div', 'ae-barra', '<i></i>');
    var botoes = el('div', 'ae-botoes');
    var bGaleria = botao('ae-acao', '<span>' + IC.galeria + '</span>Galeria', 'Escolher uma foto da galeria', function () { escolherArquivo(false); });
    var bDisparo = botao('ae-disparo', '', 'Tirar a foto agora', function () { capturar(); });
    var bLanterna = botao('ae-acao', '<span>' + IC.lanterna + '</span>Lanterna', 'Ligar ou desligar a lanterna', function () { lanterna(); });
    bLanterna.style.visibility = 'hidden';   // ocupa o lugar mesmo sem lanterna, para o botão de foto ficar no meio
    botoes.appendChild(bGaleria); botoes.appendChild(bDisparo); botoes.appendChild(bLanterna);
    baixo.appendChild(botoes);
    var aviso = el('div', 'ae-aviso');
    aviso.appendChild(pilula); aviso.appendChild(ajuda); aviso.appendChild(barra);

    // painel de conferir a foto
    var conferir = el('div', 'ae-baixo ae-oculto');
    var linha = el('div', 'ae-linha', '<span class="ae-check">' + IC.check + '</span>');
    var linhaTexto = el('span'); linha.appendChild(linhaTexto);
    var par = el('div', 'ae-par');
    par.appendChild(botao('ae-btn sec', 'Tirar outra', '', function () { recomecar(); }));
    par.appendChild(botao('ae-btn pri', 'Usar esta foto', '', function () { usarFoto(); }));
    conferir.appendChild(linha); conferir.appendChild(par);

    // sem câmera
    var erro = el('div', 'ae-erro ae-oculto');
    erro.appendChild(el('div', '', '<span style="width:84px;height:84px;border-radius:42px;background:#E3F3F1;display:flex;align-items:center;justify-content:center">' + IC.semCamera + '</span>'));
    erro.appendChild(texto(el('h2'), 'Não consegui abrir a câmera'));
    var erroTexto = texto(el('p'), '');
    erro.appendChild(erroTexto);
    erro.appendChild(botao('ae-btn pri2', 'Usar a câmera do celular', '', function () { escolherArquivo(true); }));
    erro.appendChild(botao('ae-btn sec2', 'Escolher da galeria', '', function () { escolherArquivo(false); }));
    var voltar = texto(el('a'), 'Voltar ao lançamento'); voltar.href = '#'; voltar.addEventListener('click', function (e) { e.preventDefault(); fechar(true); });
    erro.appendChild(voltar);

    var arquivo = el('input'); arquivo.type = 'file'; arquivo.accept = 'image/*'; arquivo.hidden = true;
    arquivo.addEventListener('change', function () {
      var f = arquivo.files && arquivo.files[0];
      arquivo.value = '';
      if (f) entregar(f);
    });

    [video, foto, moldura].concat(cantos).concat([aviso, topo, baixo, conferir, erro, arquivo]).forEach(function (x) { raiz.appendChild(x); });
    document.body.appendChild(raiz);
    document.addEventListener('keydown', teclaEsc);
    window.addEventListener('resize', posicionar);
    return { raiz: raiz, video: video, foto: foto, moldura: moldura, cantos: cantos, topo: topo, baixo: baixo, aviso: aviso, pilula: pilula, ajuda: ajuda,
      barra: barra, bDisparo: bDisparo, bLanterna: bLanterna, conferir: conferir, linhaTexto: linhaTexto, erro: erro,
      erroTexto: erroTexto, arquivo: arquivo, guia: null, lanternaLigada: false };
  }

  function teclaEsc(e) { if (e.key === 'Escape' && tela) fechar(true); }

  /** Moldura = retângulo entre os CENTROS dos 4 quadrados, na proporção do cartão, no espaço livre da tela. */
  function posicionar() {
    if (!tela || !pedido) return;
    // Atualização 300: a moldura usa todo o espaço entre o topo e os botões (medidos na hora), com folga só para as marcas dos cantos.
    var vw = window.innerWidth, vh = window.innerHeight, folga = 26;
    var topoH = tela.topo.offsetHeight || 72, baixoH = tela.baixo.offsetHeight || 110;
    var livreH = Math.max(160, vh - topoH - baixoH - 2 * folga);
    var w = Math.min(vw - 2 * (folga + 6), livreH * pedido.razao);
    var h = w / pedido.razao;
    var x = (vw - w) / 2, y = topoH + folga + (livreH - h) / 2;
    tela.guia = { x: x, y: y, w: w, h: h };
    var m = tela.moldura.style;
    m.left = x + 'px'; m.top = y + 'px'; m.width = w + 'px'; m.height = h + 'px';
    var a = tela.aviso.style;
    a.left = (x + 12) + 'px'; a.top = y + 'px'; a.width = (w - 24) + 'px'; a.height = h + 'px';
    var b = 6, t = 48, o = t / 2;
    var pos = [[x - o, y - o, 'top', 'left', '10px 0 0 0'], [x + w - o, y - o, 'top', 'right', '0 10px 0 0'],
      [x + w - o, y + h - o, 'bottom', 'right', '0 0 10px 0'], [x - o, y + h - o, 'bottom', 'left', '0 0 0 10px']];
    tela.cantos.forEach(function (c, i) {
      var p = pos[i];
      c.style.left = p[0] + 'px'; c.style.top = p[1] + 'px';
      c.style.borderWidth = '0'; c.style['border' + cap(p[2]) + 'Width'] = b + 'px'; c.style['border' + cap(p[3]) + 'Width'] = b + 'px';
      c.style.borderRadius = p[4];
    });
  }
  function cap(s) { return s.charAt(0).toUpperCase() + s.slice(1); }

  function mostrar(modo) {   // 'camera' | 'conferir' | 'erro'
    var cam = modo === 'camera';
    [tela.video, tela.moldura, tela.baixo, tela.aviso].concat(tela.cantos).forEach(function (x) { x.classList.toggle('ae-oculto', !cam); });
    tela.foto.classList.toggle('ae-oculto', modo !== 'conferir');
    tela.conferir.classList.toggle('ae-oculto', modo !== 'conferir');
    tela.erro.classList.toggle('ae-oculto', modo !== 'erro');
    if (modo === 'conferir') {   // a foto inteira entre o topo e os botões (Atualização 300)
      var topoH = tela.topo.offsetHeight, baixoH = tela.conferir.offsetHeight;
      tela.foto.style.top = topoH + 'px';
      tela.foto.style.height = Math.max(120, window.innerHeight - topoH - baixoH) + 'px';
    }
  }

  function situacao(achados, firmeza, torto) {
    var n = achados.filter(Boolean).length;
    tela.cantos.forEach(function (c, i) { c.style.borderColor = achados[i] ? VERDE : APAGADO; });
    var pronto = n === 4 && !torto;
    tela.pilula.classList.toggle('ok', pronto);
    tela.bDisparo.classList.toggle('ok', pronto);
    tela.barra.style.visibility = pronto ? 'visible' : 'hidden';
    tela.barra.firstChild.style.width = Math.round(100 * Math.min(1, firmeza)) + '%';
    if (n === 4 && torto) { tela.pilula.textContent = 'Endireite o cartão'; tela.ajuda.textContent = 'Segure o celular reto, bem em cima do cartão, sem inclinar.'; }
    else if (pronto) { tela.pilula.textContent = 'Segure firme…'; tela.ajuda.textContent = 'Os 4 cantos foram achados. A foto sai sozinha.'; }
    else if (n === 0) { tela.pilula.textContent = 'Enquadre o cartão'; tela.ajuda.textContent = 'Os 4 quadrados pretos dos cantos precisam ficar dentro das marcas.'; }
    else { tela.pilula.textContent = 'Aproxime um pouco'; tela.ajuda.textContent = 'Falta' + (n === 3 ? '' : 'm') + ' ' + (4 - n) + ' canto' + (n === 3 ? '' : 's') + '. Deixe o cartão reto, sem sombra e sem dedo nos cantos.'; }
  }

  // ------------------------------------------------------------------ abrir / fechar
  function abrir(titulo, subtitulo) {
    tela = montar(titulo, subtitulo);
    posicionar();
    iniciarCamera();
  }

  function iniciarCamera() {
    mostrar('camera');
    situacao([false, false, false, false], 0);
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) { semCamera('Este navegador não deixa abrir a câmera aqui.'); return; }
    navigator.mediaDevices.getUserMedia({ audio: false, video: { facingMode: { ideal: 'environment' }, width: { ideal: 1920 }, height: { ideal: 1080 } } })
      .then(function (f) {
        if (!tela) { f.getTracks().forEach(function (t) { t.stop(); }); return; }
        fluxo = f;
        tela.video.srcObject = f;
        var p = tela.video.play(); if (p && p.catch) p.catch(function () {});
        var trilha = f.getVideoTracks()[0], caps = trilha && trilha.getCapabilities ? trilha.getCapabilities() : {};
        tela.bLanterna.style.visibility = caps && caps.torch ? 'visible' : 'hidden';
        firmes = 0; ultimos = null; analisando = true; agendar();
      })
      .catch(function (e) {
        var nome = e && e.name;
        semCamera(nome === 'NotAllowedError' || nome === 'SecurityError'
          ? 'Permita o uso da câmera para este site no navegador. Ou tire a foto com a câmera do celular, como antes.'
          : 'A câmera não abriu neste aparelho. Tire a foto com a câmera do celular, como antes.');
      });
  }

  function semCamera(msg) { pararCamera(); tela.erroTexto.textContent = msg; mostrar('erro'); }

  function pararCamera() {
    analisando = false;
    if (temporizador) { clearTimeout(temporizador); temporizador = null; }
    if (fluxo) { fluxo.getTracks().forEach(function (t) { t.stop(); }); fluxo = null; }
    if (tela) tela.video.srcObject = null;
  }

  function fechar(avisar) {
    pararCamera();
    if (fotoUrl) { URL.revokeObjectURL(fotoUrl); fotoUrl = ''; }
    fotoBlob = null;
    if (tela) { tela.raiz.remove(); tela = null; }
    document.removeEventListener('keydown', teclaEsc);
    window.removeEventListener('resize', posicionar);
    if (avisar && pedido) responder(pedido.fonte, pedido.origem, { tipo: 'fechou', id: pedido.id });
    pedido = null;
  }

  function entregar(blob) {
    if (!pedido) return;
    responder(pedido.fonte, pedido.origem, { tipo: 'foto', id: pedido.id, foto: blob });
    fechar(false);
  }

  function escolherArquivo(camera) {
    if (!tela) return;
    if (camera) tela.arquivo.setAttribute('capture', 'environment'); else tela.arquivo.removeAttribute('capture');
    tela.arquivo.click();
  }

  function lanterna() {
    var trilha = fluxo && fluxo.getVideoTracks()[0];
    if (!trilha || !trilha.applyConstraints) return;
    var ligar = !tela.lanternaLigada;
    trilha.applyConstraints({ advanced: [{ torch: ligar }] }).then(function () {
      tela.lanternaLigada = ligar; tela.bLanterna.classList.toggle('ligada', ligar);
    }, function () {});
  }

  // ------------------------------------------------------------------ foto
  function capturar() {
    var v = tela && tela.video;
    if (!v || !v.videoWidth) return;
    analisando = false;
    var r = recorte(v), cv = document.createElement('canvas');
    cv.width = r.w; cv.height = r.h;
    cv.getContext('2d').drawImage(v, r.x, r.y, r.w, r.h, 0, 0, r.w, r.h);
    cv.toBlob(function (blob) {
      if (!blob || !tela) return;
      pararCamera();
      fotoBlob = blob;
      if (fotoUrl) URL.revokeObjectURL(fotoUrl);
      fotoUrl = URL.createObjectURL(blob);
      tela.foto.src = fotoUrl;
      tela.linhaTexto.textContent = ultimos ? 'Os 4 cantos foram achados. Confira se a foto está nítida e sem reflexo.' : 'Confira se o cartão inteiro aparece, nítido e sem reflexo.';
      mostrar('conferir');
    }, 'image/jpeg', 0.92);
  }

  /**
   * Atualização 301: a foto sai cortada no cartão, sem a mesa em volta, em resolução cheia.
   * - Com os 4 cantos achados: o retângulo dos 4 quadrados mais uma folga de 14% da largura em cada lado (a borda do papel
   *   fica a 6,5%; o resto é segurança para o cartão inclinado).
   * - Foto no botão, sem os 4 cantos: só o que aparece na tela (o vídeo cobre a tela e corta as sobras).
   */
  function recorte(v) {
    var VW = v.videoWidth, VH = v.videoHeight, x0, y0, x1, y1;
    if (ultimos && ultimos.length === 4) {
      var p = ultimos.map(function (c) { return [c[0] * VW, c[1] * VH]; });
      var largura = (Math.hypot(p[1][0] - p[0][0], p[1][1] - p[0][1]) + Math.hypot(p[2][0] - p[3][0], p[2][1] - p[3][1])) / 2;
      var m = 0.14 * largura;
      x0 = Math.min(p[0][0], p[3][0]) - m; x1 = Math.max(p[1][0], p[2][0]) + m;
      y0 = Math.min(p[0][1], p[1][1]) - m; y1 = Math.max(p[2][1], p[3][1]) + m;
    } else {
      var vw = window.innerWidth, vh = window.innerHeight, esc = Math.max(vw / VW, vh / VH);
      var ox = (vw - VW * esc) / 2, oy = (vh - VH * esc) / 2;
      x0 = -ox / esc; y0 = -oy / esc; x1 = (vw - ox) / esc; y1 = (vh - oy) / esc;
    }
    x0 = Math.max(0, Math.floor(x0)); y0 = Math.max(0, Math.floor(y0));
    x1 = Math.min(VW, Math.ceil(x1)); y1 = Math.min(VH, Math.ceil(y1));
    if (x1 - x0 < 50 || y1 - y0 < 50) return { x: 0, y: 0, w: VW, h: VH };
    return { x: x0, y: y0, w: x1 - x0, h: y1 - y0 };
  }

  function recomecar() {
    if (fotoUrl) { URL.revokeObjectURL(fotoUrl); fotoUrl = ''; }
    fotoBlob = null; tela.foto.removeAttribute('src');
    iniciarCamera();
  }

  function usarFoto() { if (fotoBlob) entregar(fotoBlob); }

  // ------------------------------------------------------------------ procurar os 4 cantos
  function agendar() { temporizador = setTimeout(analisar, 160); }

  function analisar() {
    temporizador = null;
    if (!analisando || !tela) return;
    var v = tela.video;
    if (!v.videoWidth || !tela.guia) { agendar(); return; }
    var r = AELeitorCantos.procurar(v, v.videoWidth, v.videoHeight, telaParaVideo(v), pedido.lado);
    var achados = r.achados;
    var n = achados.filter(Boolean).length;
    if (n === 4 && r.forma) {
      var mov = ultimos ? AELeitorCantos.movimento(ultimos, r.centros) : 1;
      firmes = mov < 0.012 ? firmes + 1 : 0;
      ultimos = r.centros;
    } else { firmes = 0; ultimos = null; }
    situacao(achados, firmes / 4, n === 4 && !r.forma);
    if (firmes >= 4) { capturar(); return; }
    agendar();
  }

  /** A moldura (em pixels da tela) convertida para pixels do vídeo (o vídeo cobre a tela inteira, cortando as sobras). */
  function telaParaVideo(v) {
    var vw = window.innerWidth, vh = window.innerHeight;
    var esc = Math.max(vw / v.videoWidth, vh / v.videoHeight);
    var ox = (vw - v.videoWidth * esc) / 2, oy = (vh - v.videoHeight * esc) / 2, g = tela.guia;
    return { x: (g.x - ox) / esc, y: (g.y - oy) / esc, w: g.w / esc, h: g.h / esc };
  }
})();

/*
 * A busca dos quadrados (separada para poder ser testada sem câmera). Mesma ideia do leitor do sistema
 * (JavaScriptCartaoLeitor.html: binarizar, componentes, filtro de quadrados), numa imagem pequena, várias vezes por segundo.
 */
var AELeitorCantos = (function () {
  'use strict';
  var LARGURA = 360;
  var cv = null, cx = null;

  function binarizar(gray, W, H) {
    var half = Math.max(6, Math.round(W / 28)), S = new Uint32Array((W + 1) * (H + 1)), bin = new Uint8Array(W * H), x, y;
    for (y = 0; y < H; y++) {
      var row = 0;
      for (x = 0; x < W; x++) { row += gray[y * W + x]; S[(y + 1) * (W + 1) + x + 1] = S[y * (W + 1) + x + 1] + row; }
    }
    for (y = 0; y < H; y++) {
      var y0 = Math.max(0, y - half), y1 = Math.min(H - 1, y + half);
      for (x = 0; x < W; x++) {
        var x0 = Math.max(0, x - half), x1 = Math.min(W - 1, x + half), area = (x1 - x0 + 1) * (y1 - y0 + 1);
        var soma = S[(y1 + 1) * (W + 1) + x1 + 1] - S[y0 * (W + 1) + x1 + 1] - S[(y1 + 1) * (W + 1) + x0] + S[y0 * (W + 1) + x0];
        bin[y * W + x] = gray[y * W + x] * area < soma * 0.82 ? 1 : 0;
      }
    }
    return bin;
  }

  /**
   * Atualização 300: o quadrado do cartão fica em papel branco. Uma faixa em volta dele (40% do lado) precisa estar quase
   * toda clara. Assim, manchas de estampa, tecido, piso etc. (que têm outras manchas escuras coladas) não acendem os cantos.
   */
  function emPapel(bin, W, H, minx, miny, maxx, maxy) {
    var m = Math.max(1, Math.round(0.4 * Math.sqrt((maxx - minx + 1) * (maxy - miny + 1))));
    var x0 = Math.max(0, minx - m), x1 = Math.min(W - 1, maxx + m), y0 = Math.max(0, miny - m), y1 = Math.min(H - 1, maxy + m);
    var total = 0, escuros = 0;
    for (var y = y0; y <= y1; y++) {
      var dentroY = y >= miny && y <= maxy;
      for (var x = x0; x <= x1; x++) {
        if (dentroY && x >= minx && x <= maxx) { x = maxx; continue; }
        total++; escuros += bin[y * W + x];
      }
    }
    return total > 0 && escuros / total <= 0.05;   // cartão: 0 a 4%; estampas testadas: 9% ou mais
  }

  function quadrados(bin, W, H, minA, maxA) {
    var lab = new Int32Array(W * H), pilha = new Int32Array(W * H), saida = [], prox = 0;
    for (var p = 0; p < W * H; p++) {
      if (!bin[p] || lab[p]) continue;
      prox++;
      var sp = 0; pilha[sp++] = p; lab[p] = prox;
      var area = 0, sx = 0, sy = 0, sxx = 0, syy = 0, sxy = 0, minx = W, maxx = 0, miny = H, maxy = 0;
      while (sp) {
        var q = pilha[--sp], y = (q / W) | 0, x = q - y * W, r;
        area++; sx += x; sy += y; sxx += x * x; syy += y * y; sxy += x * y;
        if (x < minx) minx = x; if (x > maxx) maxx = x; if (y < miny) miny = y; if (y > maxy) maxy = y;
        if (x > 0) { r = q - 1; if (bin[r] && !lab[r]) { lab[r] = prox; pilha[sp++] = r; } }
        if (x < W - 1) { r = q + 1; if (bin[r] && !lab[r]) { lab[r] = prox; pilha[sp++] = r; } }
        if (y > 0) { r = q - W; if (bin[r] && !lab[r]) { lab[r] = prox; pilha[sp++] = r; } }
        if (y < H - 1) { r = q + W; if (bin[r] && !lab[r]) { lab[r] = prox; pilha[sp++] = r; } }
      }
      if (area < minA || area > maxA) continue;
      var bw = maxx - minx + 1, bh = maxy - miny + 1;
      if (minx <= 1 || miny <= 1 || maxx >= W - 2 || maxy >= H - 2) continue;   // cortado na borda
      if (bw / bh < 0.4 || bw / bh > 2.5 || area / (bw * bh) < 0.38) continue;
      var cxm = sx / area, cym = sy / area;
      var mxx = sxx / area - cxm * cxm, myy = syy / area - cym * cym, mxy = sxy / area - cxm * cym;
      var tr = (mxx + myy) / 2, df = Math.sqrt(Math.pow((mxx - myy) / 2, 2) + mxy * mxy);
      if ((tr + df) / Math.max(tr - df, 1e-6) > 2.4) continue;
      if (!emPapel(bin, W, H, minx, miny, maxx, maxy)) continue;
      saida.push({ cx: cxm, cy: cym, lado: Math.sqrt(bw * bh) });
    }
    return saida;
  }

  /**
   * fonte: vídeo, imagem ou canvas (largura x altura em pixels); guia: a moldura em pixels da fonte (retângulo entre os
   * centros dos quadrados); ladoRel: lado do quadrado / largura da moldura.
   * Devolve { achados:[4 bool] (sup.esq, sup.dir, inf.dir, inf.esq), centros, forma (o quadrilátero tem jeito de cartão) }.
   */
  function procurar(fonte, largura, altura, guia, ladoRel) {
    var k = Math.min(1, LARGURA / largura), W = Math.max(1, Math.round(largura * k)), H = Math.max(1, Math.round(altura * k));
    if (!cv) { cv = document.createElement('canvas'); cx = cv.getContext('2d', { willReadFrequently: true }); }
    if (cv.width !== W || cv.height !== H) { cv.width = W; cv.height = H; }
    cx.drawImage(fonte, 0, 0, W, H);
    var px = cx.getImageData(0, 0, W, H).data, gray = new Uint8ClampedArray(W * H);
    for (var i = 0, p = 0; i < W * H; i++, p += 4) gray[i] = (px[p] * 77 + px[p + 1] * 150 + px[p + 2] * 29) >> 8;
    var g = { x: guia.x * k, y: guia.y * k, w: guia.w * k, h: guia.h * k };
    var esperado = Math.max(3, ladoRel * g.w);
    var bin = binarizar(gray, W, H);
    // Atualização 300: dentro da moldura precisa ser quase tudo papel liso (cartão: 5 a 13% escuro; tecido/estampa: perto de 50%).
    // Se não for, nenhum canto acende (evita cantos verdes em cima de estampa, piso, tecido).
    var escuro = 0, conta = 0, gx0 = Math.max(0, Math.round(g.x)), gx1 = Math.min(W, Math.round(g.x + g.w)), gy0 = Math.max(0, Math.round(g.y)), gy1 = Math.min(H, Math.round(g.y + g.h));
    for (var yy = gy0; yy < gy1; yy++) for (var xx = gx0; xx < gx1; xx++) { conta++; escuro += bin[yy * W + xx]; }
    var papel = conta > 0 && escuro / conta <= 0.28;
    var lista = papel ? quadrados(bin, W, H, Math.max(8, 0.12 * esperado * esperado), 6 * esperado * esperado) : [];
    var alvos = [[g.x, g.y], [g.x + g.w, g.y], [g.x + g.w, g.y + g.h], [g.x, g.y + g.h]];
    var raio = 0.2 * g.w, centros = [], lados = [], achados = alvos.map(function (a, j) {
      var melhor = null, dm = Infinity;
      lista.forEach(function (b) {
        if (b.lado < 0.45 * esperado || b.lado > 2.3 * esperado) return;
        var d = Math.hypot(b.cx - a[0], b.cy - a[1]);
        if (d < raio && d < dm) { dm = d; melhor = b; }
      });
      centros[j] = melhor ? [melhor.cx / W, melhor.cy / H] : null;
      lados[j] = melhor ? melhor.lado : 0;
      return !!melhor;
    });
    var forma = false;
    if (achados.every(Boolean)) {
      var c = centros.map(function (q) { return [q[0] * W, q[1] * H]; });
      var lado = function (a, b) { return Math.hypot(a[0] - b[0], a[1] - b[1]); };
      var l1 = (lado(c[0], c[1]) + lado(c[3], c[2])) / 2, l2 = (lado(c[1], c[2]) + lado(c[0], c[3])) / 2;
      var f = Math.min(l1, l2) / Math.max(l1, l2);
      // os 4 quadrados são do mesmo tamanho no papel (Atualização 300)
      var parecidos = Math.max.apply(null, lados) / Math.max(1e-6, Math.min.apply(null, lados)) < 1.8;
      forma = f > 0.45 && f < 0.95 && parecidos;
    }
    return { achados: achados, centros: centros, forma: forma, W: W, H: H, total: lista.length, papel: papel };
  }

  /** Quanto os 4 cantos andaram entre duas buscas (fração da imagem). */
  function movimento(a, b) {
    var m = 0;
    for (var i = 0; i < 4; i++) m = Math.max(m, Math.hypot(a[i][0] - b[i][0], a[i][1] - b[i][1]));
    return m;
  }

  return { procurar: procurar, movimento: movimento };
})();

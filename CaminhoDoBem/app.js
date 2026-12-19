/* Caminho do Bem · app de obrigações e caráter
 * O app registra e celebra; não promete prêmio. Toda escrita passa por funções
 * do banco (ver setup.sql): a criança não tem como se auto-aprovar. */
(function () {
  "use strict";
  var CFG = window.CAMINHO_CONFIG || {};
  var sb = window.supabase.createClient(CFG.url, CFG.key, {
    auth: { persistSession: true, autoRefreshToken: true, storageKey: "caminho-do-bem" }
  });
  var app = document.getElementById("app"), modal = document.getElementById("modal");

  var AVATARES = ["🦁", "🐻", "🐶", "🐱", "🦊", "🐼", "🐸", "🐵", "🐯", "🐰", "🦖", "🐢", "🚀", "⚽", "🦄", "🐧"];
  // A plantinha cresce com as estrelas: só visual, sem prêmio atrelado
  var FASES = [
    { min: 0, ic: "🌰", nome: "Sementinha" },
    { min: 10, ic: "🌱", nome: "Brotinho" },
    { min: 25, ic: "🌿", nome: "Plantinha" },
    { min: 50, ic: "🪴", nome: "Planta forte" },
    { min: 90, ic: "🌳", nome: "Árvore" },
    { min: 150, ic: "🍎", nome: "Árvore com frutos" }
  ];
  var SEGURAR_MS = 2000, ADMIN_OCIOSO_MS = 3 * 60 * 1000;

  var S = {
    familia: null, perfis: [], categorias: [], obrigacoes: [], versiculos: {},
    crianca: null, pinCrianca: null,
    admin: null, aba: "aprovar", ultimoToque: 0
  };

  // ------------------------------------------------------------ utilidades
  function esc(s) {
    return String(s == null ? "" : s).replace(/[&<>"']/g, function (c) {
      return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c];
    });
  }
  function hoje() {
    return new Intl.DateTimeFormat("en-CA", { timeZone: "America/Sao_Paulo" }).format(new Date());
  }
  function dataCurta(d) {
    var p = d.split("-"); return p[2] + "/" + p[1];
  }
  function fase(estrelas) {
    var f = FASES[0], prox = null;
    for (var i = 0; i < FASES.length; i++) {
      if (estrelas >= FASES[i].min) { f = FASES[i]; prox = FASES[i + 1] || null; }
    }
    return { atual: f, prox: prox };
  }
  function msgErro(e) {
    var m = (e && (e.message || e.error_description)) || String(e);
    if (/Failed to fetch|NetworkError|Load failed/i.test(m)) return "Sem conexão. Tente de novo.";
    if (/Invalid login credentials/i.test(m)) return "E-mail ou senha incorretos.";
    return m;
  }
  function rpc(nome, args) {
    return sb.rpc(nome, args || {}).then(function (r) {
      if (r.error) throw r.error;
      return r.data;
    });
  }
  function q(builder) {
    return builder.then(function (r) { if (r.error) throw r.error; return r; });
  }
  function $(sel) { return app.querySelector(sel) || modal.querySelector(sel); }
  // ---- voz: usa a melhor voz pt-BR do aparelho (as "Natural"/"Online" do Edge e as do Google soam bem menos robóticas)
  var TEM_VOZ = "speechSynthesis" in window, VOZ_CHAVE = "caminho-voz";
  function vozesPt() {
    return TEM_VOZ ? speechSynthesis.getVoices().filter(function (v) { return /^pt/i.test(v.lang); }) : [];
  }
  function notaVoz(v) {
    var n = 0;
    if (/^pt[-_]BR/i.test(v.lang)) n += 100;
    if (/natural|neural|online|enhanced|premium|aprimorad|melhorad/i.test(v.name)) n += 50;
    if (/google/i.test(v.name)) n += 30;
    return n;
  }
  function vozEscolhida() {
    var lista = vozesPt(), salva = null;
    try { salva = localStorage.getItem(VOZ_CHAVE); } catch (e) {}
    var s = lista.filter(function (v) { return v.name === salva; })[0];
    return s || lista.sort(function (a, b) { return notaVoz(b) - notaVoz(a); })[0] || null;
  }
  if (TEM_VOZ) speechSynthesis.getVoices();   // alguns navegadores só carregam a lista depois da 1ª chamada
  function semEmoji(t) {
    return String(t || "").replace(/[\u{1F000}-\u{1FAFF}\u{2600}-\u{27BF}\u{2B00}-\u{2BFF}\u{FE0F}\u{200D}]/gu, "").replace(/\s+/g, " ").trim();
  }
  // "1 Coríntios 6:19-20" -> "Primeira Coríntios, capítulo 6, versículos 19 a 20"
  function referenciaFalada(ref) {
    var ord = { 1: "Primeira", 2: "Segunda", 3: "Terceira" };
    var m = /^(?:([123])\s+)?(.+?)\s+(\d+):(\d+)(?:-(\d+))?$/.exec(ref || "");
    if (!m) return ref || "";
    return (m[1] ? ord[m[1]] + " " : "") + m[2] + ", capítulo " + m[3] + ", " +
      (m[5] ? "versículos " + m[4] + " a " + m[5] : "versículo " + m[4]);
  }
  function falaVersiculo(v) { return v ? v.texto + " " + referenciaFalada(v.referencia) + "." : ""; }
  function falar(partes) {
    if (!TEM_VOZ) return;
    speechSynthesis.cancel();
    var texto = [].concat(partes).map(semEmoji).filter(Boolean).map(function (p) {
      return /[.!?]$/.test(p) ? p : p + ".";   // cada parte vira uma frase, com pausa
    }).join(" "), voz = vozEscolhida();
    // Frases curtas uma a uma: evita o corte de falas longas no Chrome
    (texto.match(/[^.!?]+[.!?]*/g) || []).forEach(function (frase) {
      frase = frase.trim(); if (!frase) return;
      var u = new SpeechSynthesisUtterance(frase);
      if (voz) { u.voice = voz; u.lang = voz.lang; } else u.lang = "pt-BR";
      u.rate = 0.95; u.pitch = 1.05;
      speechSynthesis.speak(u);
    });
  }
  function confete() {
    var box = document.createElement("div"), it = ["⭐", "✨", "🌟", "💛", "🎉"];
    box.className = "confete";
    for (var i = 0; i < 18; i++) {
      var s = document.createElement("span");
      s.textContent = it[i % it.length];
      s.style.left = Math.random() * 100 + "%";
      s.style.animationDelay = Math.random() * 0.5 + "s";
      box.appendChild(s);
    }
    document.body.appendChild(box);
    setTimeout(function () { box.remove(); }, 2600);
  }

  // Pressionar e segurar: abre o modo do responsável. Toque curto faz outra coisa (ou nada).
  function segurar(el, aoSegurar, aoTocar) {
    var t = null, disparou = false;
    function inicio(e) {
      disparou = false;
      clearTimeout(t);
      t = setTimeout(function () { disparou = true; t = null; aoSegurar(); }, SEGURAR_MS);
      if (e.pointerType !== "mouse") e.preventDefault();
    }
    function fim() {
      if (t) { clearTimeout(t); t = null; if (!disparou && aoTocar) aoTocar(); }
    }
    function cancela() { clearTimeout(t); t = null; }
    el.addEventListener("pointerdown", inicio);
    el.addEventListener("pointerup", fim);
    el.addEventListener("pointerleave", cancela);
    el.addEventListener("pointercancel", cancela);
    el.addEventListener("contextmenu", function (e) { e.preventDefault(); });
  }

  // ------------------------------------------------------------ modal
  function abrirModal(html) {
    modal.innerHTML = '<div class="caixa" role="dialog" aria-modal="true">' + html + "</div>";
    modal.hidden = false;
    return modal.firstChild;
  }
  function fecharModal() {
    modal.hidden = true; modal.innerHTML = "";
    if ("speechSynthesis" in window) speechSynthesis.cancel();
  }
  modal.addEventListener("click", function (e) { if (e.target === modal && modal.dataset.fixo !== "1") fecharModal(); });

  // Teclado de PIN. validar(pin) devolve Promise<string|null> (null = ok).
  function pedirPin(titulo, digitos, validar) {
    var pin = "", ocupado = false;
    modal.dataset.fixo = "1";
    var cx = abrirModal(
      "<h2>" + esc(titulo) + "</h2>" +
      '<div class="pontos">' + new Array(digitos + 1).join("<i></i>") + "</div>" +
      '<p class="pin-erro" id="pinErro"></p>' +
      '<div class="teclado">' +
      [1, 2, 3, 4, 5, 6, 7, 8, 9].map(function (n) { return '<button data-n="' + n + '">' + n + "</button>"; }).join("") +
      '<button data-x="1" aria-label="Cancelar">✕</button><button data-n="0">0</button>' +
      '<button data-b="1" aria-label="Apagar">⌫</button></div>');
    var pontos = cx.querySelector(".pontos"), erro = cx.querySelector("#pinErro");
    function pinta() {
      var is = pontos.children;
      for (var i = 0; i < is.length; i++) is[i].className = i < pin.length ? "on" : "";
    }
    cx.querySelector(".teclado").addEventListener("click", function (e) {
      var b = e.target.closest("button");
      if (!b || ocupado) return;
      if (b.dataset.x) { modal.dataset.fixo = ""; fecharModal(); return; }
      if (b.dataset.b) { pin = pin.slice(0, -1); pinta(); return; }
      if (pin.length >= digitos) return;
      pin += b.dataset.n; erro.textContent = ""; pinta();
      if (pin.length === digitos) {
        ocupado = true;
        validar(pin).then(function (msg) {
          ocupado = false;
          if (msg) {
            erro.textContent = msg; pin = ""; pinta();
            pontos.classList.remove("erro"); void pontos.offsetWidth; pontos.classList.add("erro");
          }
        }, function (e) { ocupado = false; erro.textContent = msgErro(e); pin = ""; pinta(); });
      }
    });
  }

  // ------------------------------------------------------------ carga
  function carregarFamilia() {
    return Promise.all([
      q(sb.from("familias").select("id,nome").limit(1)),
      q(sb.from("perfis").select("id,tipo,nome,avatar,idade,is_admin,tem_pin_curto,ativo,ordem").order("ordem").order("criado_em")),
      q(sb.from("categorias").select("*").order("ordem")),
      q(sb.from("obrigacoes").select("*").order("ordem")),
      q(sb.from("versiculos").select("id,texto_parafraseado,referencia_original")),
      q(sb.from("obrigacao_perfis").select("obrigacao_id,perfil_id"))
    ]).then(function (r) {
      S.vinc = {};
      r[5].data.forEach(function (v) { S.vinc[v.obrigacao_id + "|" + v.perfil_id] = true; });
      S.familia = r[0].data[0] || null;
      S.perfis = r[1].data;
      S.categorias = r[2].data;
      S.obrigacoes = r[3].data;
      S.versiculos = {};
      r[4].data.forEach(function (v) { S.versiculos[v.id] = v; });
    });
  }
  function criancas(todas) { return S.perfis.filter(function (p) { return p.tipo === "crianca" && (todas || p.ativo); }); }
  function obrigacoesDe(perfilId) { return S.obrigacoes.filter(function (o) { return S.vinc[o.id + "|" + perfilId]; }); }
  function categoria(slug) {
    for (var i = 0; i < S.categorias.length; i++) if (S.categorias[i].slug === slug) return S.categorias[i];
    return { slug: slug, nome: slug, icone: "⭐" };
  }

  // ------------------------------------------------------------ início
  function iniciar() {
    sb.auth.getSession().then(function (r) {
      if (!r.data.session) return telaLogin();
      return carregarFamilia().then(function () {
        if (S.familia) return telaQuem();
        // Conta sem família: se tem convite, conclui; senão, cria a família
        return rpc("meu_convite").then(function (c) {
          if (c && c.tem) return telaConcluirConvite(r.data.session.user.email, S.codigoConvite || "");
          telaConfigurar();
        });
      });
    }).catch(function (e) {
      app.innerHTML = '<div class="cartao" style="margin-top:20vh;text-align:center"><p>' + esc(msgErro(e)) +
        '</p><button class="btn largo" id="denovo">Tentar de novo</button></div>';
      $("#denovo").onclick = iniciar;
    });
  }

  // Chama a função do servidor que cuida das contas (status do e-mail e conta nova por convite)
  function conta(corpo) {
    return fetch(CFG.url + "/functions/v1/caminho-conta", {
      method: "POST", headers: { "Content-Type": "application/json", apikey: CFG.key }, body: JSON.stringify(corpo)
    }).then(function (r) {
      return r.json().catch(function () { return {}; }).then(function (j) {
        if (!r.ok || j.erro) throw new Error(j.erro || "Não foi possível falar com o servidor.");
        return j;
      });
    });
  }

  // Login em etapas: primeiro só o e-mail; depois a senha (conta existente)
  // ou o código do convite + senha nova + PIN (pessoa convidada).
  function telaLogin(emailInicial) {
    app.innerHTML =
      '<div class="quem"><div style="font-size:64px">🌱</div><h1>Caminho do Bem</h1>' +
      "<p>Entrada do responsável neste aparelho.<br>Depois disso, ninguém precisa digitar senha.</p></div>" +
      '<form class="cartao form" id="f">' +
      '<label>E-mail<input type="email" name="email" autocomplete="username" required value="' + esc(emailInicial || "") + '"></label>' +
      '<p class="erro-msg" id="erro"></p><button class="btn" type="submit">Continuar</button></form>';
    var f = $("#f");
    f.email.focus();
    f.onsubmit = function (e) {
      e.preventDefault();
      var email = f.email.value.trim().toLowerCase(), b = f.querySelector("button");
      b.disabled = true; $("#erro").textContent = "";
      conta({ acao: "status", email: email }).then(function (r) {
        if (r.status === "existe") return telaSenha(email);
        if (r.status === "convidado") return telaCriarConta(email);
        $("#erro").innerHTML = "Não achamos esse e-mail.<br>Peça a um responsável da família para te convidar " +
          "(na área do responsável: Ajustes &gt; Responsáveis).";
        b.disabled = false;
      }).catch(function (err) { $("#erro").textContent = msgErro(err); b.disabled = false; });
    };
  }
  function topoEmail(email) {
    return '<div class="email-atual"><span>' + esc(email) + '</span><button type="button" class="link" id="trocar">Trocar</button></div>';
  }
  function telaSenha(email) {
    app.innerHTML =
      '<div class="quem"><div style="font-size:64px">🌱</div><h1>Que bom te ver!</h1><p>Digite sua senha.</p></div>' +
      '<form class="cartao form" id="f">' + topoEmail(email) +
      '<input type="email" name="email" autocomplete="username" value="' + esc(email) + '" hidden>' +
      '<label>Senha<input type="password" name="senha" autocomplete="current-password" required></label>' +
      '<p class="erro-msg" id="erro"></p><button class="btn" type="submit">Entrar</button></form>';
    var f = $("#f");
    $("#trocar").onclick = function () { telaLogin(email); };
    f.senha.focus();
    f.onsubmit = function (e) {
      e.preventDefault();
      var b = f.querySelector("button[type=submit]"); b.disabled = true;
      sb.auth.signInWithPassword({ email: email, password: f.senha.value })
        .then(function (r) { if (r.error) throw r.error; iniciar(); })
        .catch(function (err) {
          $("#erro").textContent = /invalid login/i.test(msgErro(err)) ? "Senha incorreta." : msgErro(err);
          b.disabled = false;
        });
    };
  }
  function camposConvite(comSenha) {
    return '<label>Código do convite<input type="text" name="codigo" inputmode="numeric" maxlength="6" autocomplete="one-time-code" required>' +
      '<span class="dica">Os 6 números que quem te convidou recebeu no app.</span></label>' +
      (comSenha
        ? '<label>Crie uma senha<input type="password" name="senha" minlength="8" autocomplete="new-password" required>' +
          '<span class="dica">Pelo menos 8 caracteres. É a senha para entrar com o seu e-mail.</span></label>' +
          '<label>Repita a senha<input type="password" name="senha2" autocomplete="new-password" required></label>'
        : "") +
      '<label>Crie o seu PIN de responsável (6 números)<input type="password" name="pin" inputmode="numeric" maxlength="6" autocomplete="off" required>' +
      '<span class="dica">É o PIN para aprovar as atividades. A criança não deve saber.</span></label>' +
      '<label>Repita o PIN<input type="password" name="pin2" inputmode="numeric" maxlength="6" autocomplete="off" required></label>';
  }
  function conferirCampos(f, comSenha) {
    if (!/^\d{6}$/.test(f.codigo.value.trim())) return "O código tem 6 números.";
    if (comSenha && f.senha.value.length < 8) return "A senha precisa ter pelo menos 8 caracteres.";
    if (comSenha && f.senha.value !== f.senha2.value) return "As senhas não são iguais.";
    if (!/^\d{6}$/.test(f.pin.value)) return "O PIN precisa ter 6 números.";
    if (f.pin.value !== f.pin2.value) return "Os PINs não são iguais.";
    return null;
  }
  function telaCriarConta(email) {
    app.innerHTML =
      '<div class="quem"><div style="font-size:64px">💌</div><h1>Você foi convidado!</h1>' +
      "<p>Falta só criar sua senha e o seu PIN.</p></div>" +
      '<form class="cartao form" id="f">' + topoEmail(email) +
      '<input type="email" name="email" autocomplete="username" value="' + esc(email) + '" hidden>' +
      camposConvite(true) + '<p class="erro-msg" id="erro"></p><button class="btn" type="submit">Criar e entrar</button></form>';
    var f = $("#f");
    $("#trocar").onclick = function () { telaLogin(email); };
    f.codigo.focus();
    f.onsubmit = function (e) {
      e.preventDefault();
      var er = conferirCampos(f, true); if (er) { $("#erro").textContent = er; return; }
      var b = f.querySelector("button[type=submit]"), codigo = f.codigo.value.trim(), pin = f.pin.value;
      b.disabled = true; $("#erro").textContent = "";
      conta({ acao: "criar", email: email, senha: f.senha.value, codigo: codigo })
        .then(function () { return sb.auth.signInWithPassword({ email: email, password: f.senha.value }); })
        .then(function (r) { if (r.error) throw r.error; return concluirConvite(codigo, pin); })
        .then(iniciar)
        .catch(function (err) { $("#erro").textContent = msgErro(err); b.disabled = false; });
    };
  }
  function concluirConvite(codigo, pin) {
    S.codigoConvite = codigo;
    return rpc("aceitar_convite", { p_codigo: codigo, p_pin: pin }).then(function (r) {
      if (!r.ok) throw new Error(r.erro);
      S.codigoConvite = null;
    });
  }
  // Conta já criada, mas o convite não foi concluído (ou a conta foi convidada de novo)
  function telaConcluirConvite(email, codigo) {
    app.innerHTML =
      '<div class="quem"><div style="font-size:64px">💌</div><h1>Você tem um convite</h1>' +
      "<p>Digite o código e crie o seu PIN para entrar na família.</p></div>" +
      '<form class="cartao form" id="f"><div class="email-atual"><span>' + esc(email) + "</span></div>" +
      camposConvite(false) + '<p class="erro-msg" id="erro"></p><button class="btn" type="submit">Entrar na família</button>' +
      '<button class="btn claro" type="button" id="sairConta">Sair desta conta</button></form>';
    var f = $("#f");
    f.codigo.value = codigo || "";
    $("#sairConta").onclick = function () { sb.auth.signOut().then(function () { location.reload(); }); };
    f.onsubmit = function (e) {
      e.preventDefault();
      var er = conferirCampos(f, false); if (er) { $("#erro").textContent = er; return; }
      var b = f.querySelector("button[type=submit]"); b.disabled = true;
      concluirConvite(f.codigo.value.trim(), f.pin.value).then(iniciar)
        .catch(function (err) { $("#erro").textContent = msgErro(err); b.disabled = false; });
    };
  }

  function telaConfigurar() {
    var avatar = AVATARES[0];
    app.innerHTML =
      '<div class="quem" style="margin-top:4vh"><div style="font-size:56px">🏡</div><h1>Vamos começar</h1>' +
      "<p>Isto aparece uma vez só.</p></div>" +
      '<form class="cartao form" id="f">' +
      '<label>Nome da família<input type="text" name="familia" placeholder="Família Silva" maxlength="60" required></label>' +
      '<label>Seu nome (responsável)<input type="text" name="pai" placeholder="Papai" maxlength="40" required></label>' +
      '<label>PIN do responsável (6 dígitos)<input type="password" name="pin" inputmode="numeric" pattern="\\d{6}" maxlength="6" autocomplete="new-password" required>' +
      '<span class="dica">É ele que libera as aprovações. A criança não deve saber.</span></label>' +
      '<label>Repita o PIN<input type="password" name="pin2" inputmode="numeric" pattern="\\d{6}" maxlength="6" autocomplete="new-password" required></label>' +
      '<label>Nome da criança<input type="text" name="crianca" maxlength="40" required></label>' +
      '<label>Idade<input type="number" name="idade" min="1" max="17" value="6"></label>' +
      '<div><label style="margin-bottom:6px">Escolha o bichinho</label><div class="avatares" id="av">' +
      AVATARES.map(function (a, i) { return '<button type="button" class="' + (i ? "" : "sel") + '">' + a + "</button>"; }).join("") +
      '</div></div><p class="erro-msg" id="erro"></p><button class="btn" type="submit">Criar</button></form>';
    $("#av").onclick = function (e) {
      var b = e.target.closest("button"); if (!b) return;
      avatar = b.textContent;
      [].forEach.call(this.children, function (c) { c.classList.toggle("sel", c === b); });
    };
    $("#f").onsubmit = function (e) {
      e.preventDefault();
      var f = e.target, b = f.querySelector("button[type=submit]");
      if (!/^\d{6}$/.test(f.pin.value)) { $("#erro").textContent = "O PIN precisa ter 6 números."; return; }
      if (f.pin.value !== f.pin2.value) { $("#erro").textContent = "Os PINs não são iguais."; return; }
      b.disabled = true;
      rpc("criar_familia", {
        p_nome_familia: f.familia.value, p_nome_pai: f.pai.value, p_pin_pai: f.pin.value,
        p_nome_crianca: f.crianca.value, p_avatar: avatar, p_idade: parseInt(f.idade.value, 10) || null
      }).then(iniciar).catch(function (err) { $("#erro").textContent = msgErro(err); b.disabled = false; });
    };
  }

  // ------------------------------------------------------------ quem é você
  function telaQuem() {
    S.crianca = null; S.pinCrianca = null;
    var lista = criancas();
    app.innerHTML =
      '<div class="topo"><div class="icone-perfil" id="casa" aria-hidden="true">🏡</div>' +
      '<div class="titulo"><b>' + esc(S.familia.nome) + "</b></div></div>" +
      '<div class="quem"><h1>Quem é você?</h1><p>Toque no seu bichinho</p></div>' +
      '<div class="criancas">' +
      lista.map(function (p) {
        return '<button class="crianca-btn" data-id="' + p.id + '"><span>' + esc(p.avatar) + "</span>" + esc(p.nome) + "</button>";
      }).join("") + "</div>";
    segurar($("#casa"), entrarAdmin);
    app.querySelector(".criancas").onclick = function (e) {
      var b = e.target.closest(".crianca-btn"); if (!b) return;
      var p = S.perfis.filter(function (x) { return x.id === b.dataset.id; })[0];
      if (!p.tem_pin_curto) return abrirCrianca(p, null);
      pedirPin("Oi, " + p.nome + "! Qual é o seu PIN?", 4, function (pin) {
        return rpc("entrar_crianca", { p_perfil: p.id, p_pin: pin }).then(function (r) {
          if (!r.ok) return r.erro;
          modal.dataset.fixo = ""; fecharModal(); abrirCrianca(p, pin); return null;
        });
      });
    };
  }

  // ------------------------------------------------------------ criança
  function abrirCrianca(p, pin) {
    S.crianca = p; S.pinCrianca = pin;
    app.innerHTML = '<p class="carregando">' + esc(p.avatar) + "</p>";
    telaCrianca(true);
  }

  function telaCrianca(comCelebracao) {
    var p = S.crianca, dia = hoje();
    Promise.all([
      q(sb.from("registros").select("id,obrigacao_id,status,versiculo_id").eq("perfil_id", p.id).eq("data", dia)),
      q(sb.from("registros").select("id", { count: "exact", head: true }).eq("perfil_id", p.id).eq("status", "aprovado")),
      comCelebracao
        ? q(sb.from("registros").select("id,obrigacao_id,versiculo_id").eq("perfil_id", p.id).eq("status", "aprovado").eq("celebrado", false).order("aprovado_em"))
        : Promise.resolve({ data: [] })
    ]).then(function (r) {
      var porObrig = {};
      r[0].data.forEach(function (x) { porObrig[x.obrigacao_id] = x; });
      var estrelas = r[1].count || 0, ativas = obrigacoesDe(p.id).filter(function (o) { return o.ativo; });
      var feitas = ativas.filter(function (o) { return porObrig[o.id] && porObrig[o.id].status === "aprovado"; }).length;
      var fz = fase(estrelas);
      var pctFase = fz.prox ? Math.round((estrelas - fz.atual.min) / (fz.prox.min - fz.atual.min) * 100) : 100;

      var html =
        '<div class="topo"><div class="icone-perfil" id="eu" aria-label="Trocar de perfil">' + esc(p.avatar) + "</div>" +
        '<div class="titulo"><h1>Oi, ' + esc(p.nome) + "!</h1><small>" +
        new Date().toLocaleDateString("pt-BR", { weekday: "long", day: "numeric", month: "long", timeZone: "America/Sao_Paulo" }) +
        "</small></div></div>" +
        '<div class="planta"><div class="fase">' + fz.atual.ic + '</div><div class="info"><b>' + fz.atual.nome + "</b>" +
        '<div class="estrelas">⭐ ' + estrelas + " estrela" + (estrelas === 1 ? "" : "s") + "</div>" +
        (fz.prox ? '<div class="barra"><i style="width:' + pctFase + '%"></i></div><div class="barra-legenda">Faltam ' +
          (fz.prox.min - estrelas) + " para virar " + fz.prox.nome.toLowerCase() + " " + fz.prox.ic + "</div>"
          : '<div class="barra-legenda">Sua árvore está cheia de frutos!</div>') +
        "</div></div>" +
        '<h2>Hoje: ' + feitas + " de " + ativas.length + "</h2>" +
        '<div class="barra" style="margin:-4px 4px 14px"><i style="width:' + (ativas.length ? feitas / ativas.length * 100 : 0) + '%"></i></div>' +
        '<div class="lista">' +
        ativas.map(function (o) {
          var reg = porObrig[o.id], st = reg ? reg.status : "", sub = "", ic = "";
          if (st === "aprovado") { ic = "⭐"; sub = "Feito!"; }
          else if (st === "pendente") { ic = "👀"; sub = "Esperando o papai ou a mamãe ver"; }
          else if (st === "recusado") { ic = "😢"; sub = "Hoje não deu. Amanhã tem de novo!"; }
          else if (o.exige_aprovacao) sub = "O papai ou a mamãe confirma";
          return '<button class="tarefa ' + st + '" data-id="' + o.id + '"><span class="ic">' + esc(o.icone) + "</span>" +
            '<span class="nome">' + esc(o.nome) + (sub ? "<small>" + sub + "</small>" : "") + "</span>" +
            '<span class="estado">' + ic + "</span></button>";
        }).join("") + "</div>";
      if (!ativas.length) html += '<div class="vazio"><div>🌤️</div>Nada por aqui hoje.</div>';
      app.innerHTML = html;

      segurar($("#eu"), entrarAdmin, telaQuem);
      app.querySelector(".lista").onclick = function (e) {
        var b = e.target.closest(".tarefa"); if (!b) return;
        var o = S.obrigacoes.filter(function (x) { return x.id === b.dataset.id; })[0], reg = porObrig[o.id];
        if (!reg) return abrirTarefa(o);
        if (reg.status === "recusado") return mostrarRecusado(o);
        if (reg.status === "aprovado" && o.exige_aprovacao) return mostrarVersiculo(o, reg.versiculo_id);
        perguntarDesfazer(o, reg);
      };
      if (r[2].data.length) celebrarAprovados(r[2].data);
    }).catch(function (e) {
      app.innerHTML = '<div class="cartao" style="margin-top:20vh;text-align:center"><p>' + esc(msgErro(e)) +
        '</p><button class="btn largo" id="denovo">Tentar de novo</button></div>';
      $("#denovo").onclick = function () { telaCrianca(comCelebracao); };
    });
  }

  // Primeiro toque: lê o que é a atividade; só marca quando a criança confirma.
  function abrirTarefa(o) {
    modal.dataset.fixo = "";
    var aviso = o.exige_aprovacao ? "Depois o papai ou a mamãe confirma." : "";
    var fala = [o.nome, o.descricao || "", "Você já fez isso?", aviso];
    var cx = abrirModal('<div class="grande">' + esc(o.icone) + "</div><h2>" + esc(o.nome) + "</h2>" +
      (o.descricao ? '<p class="descricao">' + esc(o.descricao) + "</p>" : "") +
      '<p class="pergunta">Você já fez isso?</p>' +
      (aviso ? '<p class="sub">' + aviso + "</p>" : "") +
      '<button class="ouvir" id="ouvir">🔊 Ouvir de novo</button>' +
      '<button class="btn largo" id="fiz">✅ Eu fiz!</button>' +
      '<button class="btn largo claro" id="ainda" style="margin-top:10px">Ainda não</button>');
    cx.querySelector("#ouvir").onclick = function () { falar(fala); };
    cx.querySelector("#ainda").onclick = fecharModal;
    cx.querySelector("#fiz").onclick = function () { marcar(o, this); };
    falar(fala);
  }

  function marcar(o, botao) {
    botao.disabled = true;
    rpc("marcar_feita", { p_perfil: S.crianca.id, p_obrigacao: o.id, p_pin: S.pinCrianca }).then(function (r) {
      if (!r.ok) { botao.disabled = false; return alert(r.erro); }
      if (r.status === "recusado") { telaCrianca(false); return mostrarRecusado(); }
      if (r.status === "aprovado") {
        confete();
        caixaCelebracao("🎉", "Muito bem, " + S.crianca.nome + "!", "Você ganhou uma estrela ⭐", r.versiculo);
      } else if (r.status === "pendente") {
        caixaSimples("👀", "Pronto!", "Agora o papai ou a mamãe vai ver o que você fez.");
      }
      telaCrianca(false);
    }).catch(function (e) { botao.disabled = false; alert(msgErro(e)); });
  }

  function caixaCelebracao(grande, titulo, sub, v) {
    modal.dataset.fixo = "";
    var cx = abrirModal('<div class="grande">' + grande + "</div><h2>" + esc(titulo) + '</h2><p class="sub">' + esc(sub) + "</p>" +
      (v ? '<div class="versiculo">' + esc(v.texto) + "<cite>" + esc(v.referencia) + "</cite></div>" +
        '<button class="ouvir" id="ouvir">🔊 Ouvir</button>' : "") +
      '<button class="btn largo" id="ok">Continuar</button>');
    var fala = [titulo, sub, falaVersiculo(v)];
    if (v) cx.querySelector("#ouvir").onclick = function () { falar(fala); };
    cx.querySelector("#ok").onclick = fecharModal;
    falar(fala);
  }
  function caixaSimples(grande, titulo, sub) {
    modal.dataset.fixo = "";
    var cx = abrirModal('<div class="grande">' + grande + "</div><h2>" + esc(titulo) + '</h2><p class="sub">' + esc(sub) +
      '</p><button class="ouvir" id="ouvir">🔊 Ouvir</button><button class="btn largo" id="ok">Ok</button>');
    cx.querySelector("#ouvir").onclick = function () { falar([titulo, sub]); };
    cx.querySelector("#ok").onclick = fecharModal;
    falar([titulo, sub]);
  }
  function versiculo(id) {
    var v = S.versiculos[id];
    return v ? { texto: v.texto_parafraseado, referencia: v.referencia_original } : null;
  }
  function mostrarVersiculo(o, vid) {
    caixaCelebracao("⭐", o.nome, "Isso já está feito hoje!", versiculo(vid));
  }
  function mostrarRecusado() {
    caixaCelebracao("😢", "Hoje não deu", "O papai ou a mamãe viu que essa não foi feita hoje. Amanhã você tenta de novo!",
      { texto: "O carinho de Deus é novinho todas as manhãs.", referencia: "Lamentações 3:22-23" });
  }
  function perguntarDesfazer(o, reg) {
    modal.dataset.fixo = "";
    var sub = reg.status === "pendente" ? "Está esperando o papai ou a mamãe ver." : "Isso já está feito hoje!";
    var v = reg.status === "aprovado" ? versiculo(reg.versiculo_id) : null, fala = [o.nome, sub, falaVersiculo(v)];
    var cx = abrirModal('<div class="grande">' + esc(o.icone) + "</div><h2>" + esc(o.nome) + "</h2>" +
      '<p class="sub">' + sub + "</p>" +
      (v ? '<div class="versiculo">' + esc(v.texto) + "<cite>" + esc(v.referencia) + "</cite></div>" : "") +
      '<button class="ouvir" id="ouvir">🔊 Ouvir</button>' +
      '<button class="btn largo" id="ok">Ok</button><button class="link" id="desf" style="margin-top:10px">Marquei sem querer</button>');
    cx.querySelector("#ouvir").onclick = function () { falar(fala); };
    cx.querySelector("#ok").onclick = fecharModal;
    falar(fala);
    cx.querySelector("#desf").onclick = function () {
      rpc("desmarcar", { p_perfil: S.crianca.id, p_obrigacao: o.id, p_pin: S.pinCrianca })
        .then(function () { fecharModal(); telaCrianca(false); })
        .catch(function (e) { alert(msgErro(e)); });
    };
  }

  function celebrarAprovados(regs) {
    var nomes = regs.map(function (r) {
      var o = S.obrigacoes.filter(function (x) { return x.id === r.obrigacao_id; })[0];
      return o ? o.icone + " " + o.nome : "";
    }).filter(Boolean);
    var v = null;
    for (var i = regs.length - 1; i >= 0 && !v; i--) v = versiculo(regs[i].versiculo_id);
    confete();
    modal.dataset.fixo = "";
    var cx = abrirModal('<div class="grande">🌟</div><h2>O papai ou a mamãe viu!</h2>' +
      '<p class="sub">' + nomes.map(esc).join("<br>") + "</p>" +
      '<p class="sub" style="margin-top:8px"><b>+' + regs.length + " estrela" + (regs.length === 1 ? "" : "s") + " ⭐</b></p>" +
      (v ? '<div class="versiculo">' + esc(v.texto) + "<cite>" + esc(v.referencia) + '</cite></div><button class="ouvir" id="ouvir">🔊 Ouvir</button>' : "") +
      '<button class="btn largo" id="ok">Continuar</button>');
    var fala = ["O papai ou a mamãe viu!", nomes.join(". ") + ".",
      "Mais " + (regs.length === 1 ? "uma estrela" : regs.length + " estrelas") + "!", falaVersiculo(v)];
    if (v) cx.querySelector("#ouvir").onclick = function () { falar(fala); };
    cx.querySelector("#ok").onclick = fecharModal;
    falar(fala);
    rpc("marcar_celebrado", { p_perfil: S.crianca.id, p_registros: regs.map(function (r) { return r.id; }) }).catch(function () {});
  }

  // ------------------------------------------------------------ responsável
  function entrarAdmin() {
    if (navigator.vibrate) navigator.vibrate(30);
    pedirPin("PIN", 6, function (pin) {
      return rpc("entrar_admin", { p_pin: pin }).then(function (r) {
        if (!r.ok) return r.erro;
        modal.dataset.fixo = ""; fecharModal();
        S.admin = { token: r.token, nome: r.nome }; S.aba = "aprovar"; S.ultimoToque = Date.now();
        telaAdmin();
        return null;
      });
    });
  }
  function sairAdmin() {
    if (S.admin) rpc("sair_admin", { p_token: S.admin.token }).catch(function () {});
    S.admin = null; fecharModal();
    carregarFamilia().then(telaQuem, telaQuem);
  }
  // Trava sozinho se o responsável largar o aparelho no modo admin
  document.addEventListener("pointerdown", function () { S.ultimoToque = Date.now(); }, true);
  setInterval(function () {
    if (S.admin && Date.now() - S.ultimoToque > ADMIN_OCIOSO_MS) sairAdmin();
  }, 15000);
  document.addEventListener("visibilitychange", function () {
    if (document.hidden && S.admin) sairAdmin();
  });

  function falhaAdmin(e) {
    var m = msgErro(e);
    if (/expirou/i.test(m)) { S.admin = null; alert(m); carregarFamilia().then(telaQuem, telaQuem); return; }
    alert(m);
  }

  function telaAdmin() {
    if (!S.admin) return telaQuem();
    rpc("admin_fila", { p_token: S.admin.token }).then(function (fila) {
      var n = fila.pendentes.length;
      var html =
        '<div class="topo"><div class="icone-perfil">🔒</div><div class="titulo"><h1>Responsável</h1><small>' +
        esc(S.admin.nome) + " · " + esc(S.familia.nome) + "</small></div>" +
        '<button class="btn peq claro" id="sair">Sair</button></div>' +
        '<div class="abas">' +
        aba("aprovar", "Aprovar" + (n ? '<span class="badge">' + n + "</span>" : "")) +
        aba("hoje", "Hoje") + aba("obrigacoes", "Obrigações") + aba("ajustes", "Ajustes") + "</div>" +
        '<div id="conteudo"></div>';
      app.innerHTML = html;
      $("#sair").onclick = sairAdmin;
      app.querySelector(".abas").onclick = function (e) {
        var b = e.target.closest("button"); if (!b) return;
        S.aba = b.dataset.aba; telaAdmin();
      };
      var c = $("#conteudo");
      if (S.aba === "aprovar") abaAprovar(c, fila.pendentes);
      else if (S.aba === "hoje") abaHoje(c, fila.hoje);
      else if (S.aba === "obrigacoes") abaObrigacoes(c);
      else abaAjustes(c);
    }).catch(falhaAdmin);
  }
  function aba(id, rotulo) {
    return '<button data-aba="' + id + '" class="' + (S.aba === id ? "on" : "") + '">' + rotulo + "</button>";
  }

  function abaAprovar(c, pend) {
    if (!pend.length) { c.innerHTML = '<div class="vazio"><div>✅</div>Nada esperando aprovação.</div>'; return; }
    var dia = hoje();
    c.innerHTML = '<div class="secao">' + pend.map(function (r) {
      return '<div class="item" data-id="' + r.id + '"><span class="ic">' + esc(r.icone) + "</span>" +
        '<div class="txt"><b>' + esc(r.obrigacao) + "</b><small>" + esc(r.avatar) + " " + esc(r.perfil) +
        (r.data !== dia ? " · " + dataCurta(r.data) : "") + "</small></div>" +
        '<div class="acoes"><button class="redondo nao" data-a="0" aria-label="Recusar">✕</button>' +
        '<button class="redondo sim" data-a="1" aria-label="Aprovar">✓</button></div></div>';
    }).join("") + "</div>";
    c.onclick = function (e) {
      var b = e.target.closest("button[data-a]"); if (!b) return;
      var it = b.closest(".item"); it.style.opacity = ".4";
      rpc("decidir", { p_token: S.admin.token, p_registro: it.dataset.id, p_aprovar: b.dataset.a === "1" })
        .then(telaAdmin).catch(function (err) { it.style.opacity = ""; falhaAdmin(err); });
    };
  }

  // Todas as obrigações de hoje, por criança. O responsável pode marcar "não fez" (trava
  // a atividade até amanhã, com carinha triste), destravar, ou aprovar uma travada.
  function abaHoje(c, regs) {
    var lista = criancas();
    var porChave = {};
    regs.forEach(function (r) { porChave[r.perfil_id + ":" + r.obrigacao_id] = r; });
    if (!lista.length) { c.innerHTML = '<div class="vazio"><div>🌤️</div>Nenhuma criança ativa.</div>'; return; }
    c.innerHTML = '<p class="dica" style="margin:0 4px 10px">😢 Não fez: trava a atividade até amanhã. ' +
      "A criança vê uma carinha triste e não consegue marcar.</p>" +
      lista.map(function (p) {
        var ativas = obrigacoesDe(p.id).filter(function (o) { return o.ativo; });
        return (lista.length > 1 ? "<h2>" + esc(p.avatar + " " + p.nome) + "</h2>" : "") +
          (ativas.length ? "" : '<p class="dica" style="margin:0 4px 14px">Nenhuma obrigação ativa.</p>') +
          '<div class="secao">' +
          ativas.map(function (o) {
            var r = porChave[p.id + ":" + o.id], st = r ? r.status : "", estado, botoes;
            if (st === "aprovado") estado = '<span class="tag aprovado">⭐ Feito</span>';
            else if (st === "pendente") estado = '<span class="tag pendente">👀 Esperando</span>';
            else if (st === "recusado") estado = '<span class="tag recusado">😢 Não fez</span>';
            else estado = '<span class="tag desligado">Ainda não</span>';
            botoes = st === "recusado"
              ? '<button class="btn peq claro" data-ac="destravar">Destravar</button>' +
                '<button class="btn peq" data-ac="aprovar" data-reg="' + r.id + '">Fez</button>'
              : '<button class="btn peq claro triste" data-ac="travar">😢 Não fez</button>';
            return '<div class="item" data-p="' + p.id + '" data-o="' + o.id + '" data-st="' + st + '">' +
              '<span class="ic">' + esc(o.icone) + '</span><div class="txt"><b>' + esc(o.nome) + "</b><small>" + estado +
              "</small></div><div class=\"acoes\">" + botoes + "</div></div>";
          }).join("") + "</div>";
      }).join("");
    c.onclick = function (e) {
      var b = e.target.closest("button[data-ac]"); if (!b) return;
      var it = b.closest(".item"), ac = b.dataset.ac, pr;
      if (ac === "travar" && it.dataset.st === "aprovado" && !confirm("Já estava como feito. Marcar como não feito? A estrela sai.")) return;
      it.style.opacity = ".4";
      pr = ac === "aprovar"
        ? rpc("decidir", { p_token: S.admin.token, p_registro: b.dataset.reg, p_aprovar: true })
        : rpc("admin_travar", { p_token: S.admin.token, p_perfil: it.dataset.p, p_obrigacao: it.dataset.o, p_travar: ac === "travar" });
      pr.then(telaAdmin).catch(function (err) { it.style.opacity = ""; falhaAdmin(err); });
    };
  }

  // Cadastro único de atividades. Cada uma mostra os bichinhos das crianças:
  // tocar no bichinho liga ou desliga a atividade para aquela criança.
  function abaObrigacoes(c) {
    var lista = criancas();
    c.innerHTML = '<p class="dica" style="margin:0 4px 10px">' +
      (lista.length > 1 ? "Toque no bichinho para ligar ou desligar a atividade para cada criança. " : "") +
      "Toque no nome para editar.</p>" +
      (S.obrigacoes.length ? '<div class="secao">' + S.obrigacoes.map(function (o) {
        var cat = categoria(o.categoria);
        return '<div class="item obrig" data-id="' + o.id + '">' +
          '<button class="editar" data-editar="1"><span class="ic">' + esc(o.icone) + "</span>" +
          '<span class="txt"><b>' + esc(o.nome) + "</b><small>" + esc(cat.nome) +
          (o.exige_aprovacao ? " · precisa de aprovação" : " · a criança marca sozinha") +
          (o.ativo ? "" : ' · <span class="tag desligado">Desligada</span>') + "</small></span></button>" +
          '<div class="chips">' + lista.map(function (p) {
            var on = !!S.vinc[o.id + "|" + p.id];
            return '<button class="chip' + (on ? " on" : "") + '" data-p="' + p.id + '" aria-pressed="' + on + '">' +
              esc(p.avatar) + " " + esc(p.nome) + "</button>";
          }).join("") + "</div></div>";
      }).join("") + "</div>" : '<div class="vazio"><div>📝</div>Nenhuma atividade cadastrada.</div>') +
      '<button class="btn largo" id="pronta">📚 Escolher da lista pronta</button>' +
      '<button class="btn largo claro" id="nova" style="margin-top:10px">+ Criar atividade minha</button>' +
      '<p class="dica" style="margin:10px 4px 0">Para adicionar outra criança: aba Ajustes.</p>';
    c.onclick = function (e) {
      if (e.target.closest("#nova")) return editarObrigacao(null);
      if (e.target.closest("#pronta")) return listaPronta(c);
      var it = e.target.closest(".item"); if (!it) return;
      var o = S.obrigacoes.filter(function (x) { return x.id === it.dataset.id; })[0];
      if (e.target.closest("[data-editar]")) return editarObrigacao(o);
      var ch = e.target.closest(".chip"); if (!ch || ch.disabled) return;
      var chave = o.id + "|" + ch.dataset.p, ligar = !S.vinc[chave];
      ch.disabled = true; ch.classList.toggle("on", ligar);
      rpc("vincular_obrigacao", { p_token: S.admin.token, p_obrigacao: o.id, p_perfil: ch.dataset.p, p_ligar: ligar })
        .then(function () { if (ligar) S.vinc[chave] = true; else delete S.vinc[chave]; ch.setAttribute("aria-pressed", ligar); })
        .catch(function (err) { ch.classList.toggle("on", !ligar); falhaAdmin(err); })
        .then(function () { ch.disabled = false; });
    };
  }

  // Lista pronta: escolhe várias sugestões de uma vez e liga às crianças marcadas.
  var FAIXAS = [["", "Tudo"], ["todas", "Todas as idades"], ["3-5", "3 a 5 anos"], ["6-8", "6 a 8 anos"], ["9-12", "9 a 12 anos"]];
  function chaveNome(t) {
    return String(t || "").trim().toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "");
  }
  function listaPronta(c) {
    c.innerHTML = '<p class="carregando">📚</p>';
    q(sb.from("sugestoes").select("*").order("ordem")).then(function (r) {
      var sug = r.data, marcadas = {}, filtro = "", lista = criancas();
      var jaTem = {};
      S.obrigacoes.forEach(function (o) { jaTem[chaveNome(o.nome)] = o; });
      function desenhar() {
        var vis = sug.filter(function (s) { return !filtro || s.faixa === filtro; });
        var n = Object.keys(marcadas).length;
        c.innerHTML =
          '<button class="link" id="voltar">‹ Voltar para Obrigações</button>' +
          '<p class="dica" style="margin:8px 4px 10px">Toque para escolher. As atividades escolhidas entram no seu cadastro e ' +
          "ficam ligadas às crianças marcadas lá embaixo.</p>" +
          '<div class="chips filtros">' + FAIXAS.map(function (fx) {
            return '<button class="chip' + (filtro === fx[0] ? " on" : "") + '" data-faixa="' + fx[0] + '">' + fx[1] + "</button>";
          }).join("") + "</div>" +
          '<div class="secao sugestoes">' + vis.map(function (s) {
            var ja = jaTem[chaveNome(s.nome)], sel = !!marcadas[s.id];
            return '<button class="item sug' + (sel ? " sel" : "") + '" data-id="' + s.id + '">' +
              '<span class="ic">' + esc(s.icone) + '</span><span class="txt"><b>' + esc(s.nome) + "</b><small>" +
              esc(s.descricao || "") + "</small>" +
              (ja ? '<small class="ja">✓ Já está no seu cadastro' + (sel ? " (só vai ligar às crianças)" : "") + "</small>" : "") +
              '</span><span class="marca">' + (sel ? "✓" : "") + "</span></button>";
          }).join("") + "</div>" +
          '<div class="barra-sug">' +
          (lista.length > 1 ? '<div class="chips" id="paraS">' + lista.map(function (p) {
            return '<button class="chip' + (S.paraSug && !S.paraSug[p.id] ? "" : " on") + '" data-p="' + p.id + '">' +
              esc(p.avatar) + " " + esc(p.nome) + "</button>";
          }).join("") + "</div>" : "") +
          '<button class="btn largo" id="add"' + (n ? "" : " disabled") + ">Adicionar " + (n || "") +
          (n === 1 ? " atividade" : n ? " atividades" : "") + "</button></div>";
      }
      S.paraSug = null;
      desenhar();
      c.onclick = function (e) {
        if (e.target.closest("#voltar")) return abaObrigacoes(c);
        var fx = e.target.closest("[data-faixa]");
        if (fx) { filtro = fx.dataset.faixa; return desenhar(); }
        var ch = e.target.closest("#paraS .chip");
        if (ch) {
          S.paraSug = S.paraSug || lista.reduce(function (a, p) { a[p.id] = true; return a; }, {});
          if (S.paraSug[ch.dataset.p]) delete S.paraSug[ch.dataset.p]; else S.paraSug[ch.dataset.p] = true;
          return desenhar();
        }
        var it = e.target.closest(".item.sug");
        if (it) {
          if (marcadas[it.dataset.id]) delete marcadas[it.dataset.id]; else marcadas[it.dataset.id] = true;
          var y = window.scrollY; desenhar(); window.scrollTo(0, y); return;
        }
        var add = e.target.closest("#add");
        if (add && !add.disabled) {
          var perfis = lista.filter(function (p) { return !S.paraSug || S.paraSug[p.id]; }).map(function (p) { return p.id; });
          if (!perfis.length) return alert("Escolha pelo menos uma criança.");
          add.disabled = true;
          rpc("adicionar_sugestoes", { p_token: S.admin.token, p_ids: Object.keys(marcadas).map(Number), p_perfis: perfis })
            .then(function (novas) {
              var total = Object.keys(marcadas).length;
              return carregarFamilia().then(function () {
                alert(total + (total === 1 ? " atividade pronta." : " atividades prontas.") +
                  (novas < total ? "\n" + (total - novas) + " já estava" + (total - novas === 1 ? "" : "m") + " no cadastro e só foi ligada às crianças." : ""));
                telaAdmin();
              });
            })
            .catch(function (err) { add.disabled = false; falhaAdmin(err); });
        }
      };
    }).catch(falhaAdmin);
  }

  function editarObrigacao(o) {
    modal.dataset.fixo = "";
    var novo = !o, lista = criancas();
    o = o || { nome: "", categoria: S.categorias[0] && S.categorias[0].slug, icone: "⭐", exige_aprovacao: false, ativo: true };
    var cx = abrirModal('<h2 style="margin-bottom:14px">' + (novo ? "Nova atividade" : "Editar atividade") + "</h2>" +
      '<form class="form" id="fo">' +
      '<label>Nome<input type="text" name="nome" maxlength="80" required value="' + esc(o.nome) + '"></label>' +
      '<label>O que é (lido para a criança)<textarea name="descricao" maxlength="200" rows="2">' + esc(o.descricao || "") + "</textarea>" +
      '<span class="dica">Ex.: "Esticar o lençol e ajeitar o travesseiro."</span></label>' +
      '<label>Ícone (um emoji)<input type="text" name="icone" maxlength="8" value="' + esc(o.icone) + '"></label>' +
      '<label>Categoria<select name="categoria">' + S.categorias.map(function (c) {
        return '<option value="' + esc(c.slug) + '"' + (c.slug === o.categoria ? " selected" : "") + ">" + esc(c.icone + " " + c.nome) + "</option>";
      }).join("") + "</select><span class=\"dica\">Define de onde vêm os versículos.</span></label>" +
      '<div><label style="margin-bottom:6px">Para quem</label><div class="chips" id="para">' +
      lista.map(function (p) {
        var on = novo || !!S.vinc[o.id + "|" + p.id];
        return '<button type="button" class="chip' + (on ? " on" : "") + '" data-p="' + p.id + '">' + esc(p.avatar) + " " + esc(p.nome) + "</button>";
      }).join("") + "</div></div>" +
      '<label class="check"><input type="checkbox" name="aprov"' + (o.exige_aprovacao ? " checked" : "") + "> Precisa da minha aprovação</label>" +
      '<label class="check"><input type="checkbox" name="ativo"' + (o.ativo ? " checked" : "") + "> Ativa (aparece para as crianças)</label>" +
      '<p class="erro-msg" id="erroO"></p>' +
      '<button class="btn" type="submit">Salvar</button><button class="btn claro" type="button" id="canc">Cancelar</button></form>');
    cx.querySelector("#para").onclick = function (e) {
      var b = e.target.closest(".chip"); if (b) b.classList.toggle("on");
    };
    cx.querySelector("#canc").onclick = fecharModal;
    cx.querySelector("#fo").onsubmit = function (e) {
      e.preventDefault();
      var f = e.target;
      var perfis = [].map.call(cx.querySelectorAll("#para .chip.on"), function (b) { return b.dataset.p; });
      // Crianças desligadas (ocultas aqui) mantêm o vínculo que já tinham
      criancas(true).forEach(function (p) { if (!p.ativo && !novo && S.vinc[o.id + "|" + p.id]) perfis.push(p.id); });
      rpc("salvar_obrigacao", {
        p_token: S.admin.token, p_id: novo ? null : o.id, p_nome: f.nome.value, p_categoria: f.categoria.value,
        p_icone: f.icone.value.trim(), p_exige_aprovacao: f.aprov.checked, p_ativo: f.ativo.checked,
        p_descricao: f.descricao.value, p_perfis: perfis
      }).then(function () { fecharModal(); return carregarFamilia(); }).then(telaAdmin)
        .catch(function (err) {
          if (/expirou/i.test(msgErro(err))) { fecharModal(); return falhaAdmin(err); }
          cx.querySelector("#erroO").textContent = msgErro(err);
        });
    };
  }

  function abaAjustes(c) {
    var lista = criancas(true);
    c.innerHTML =
      '<div class="cartao form" style="margin-bottom:14px"><b>Voz da leitura</b>' +
      '<label>Voz deste aparelho<select id="voz"></select>' +
      '<span class="dica">As vozes com "Natural", "Online", "Google" ou "Aprimorada" no nome soam menos robóticas.</span></label>' +
      '<button class="btn claro" id="testarVoz">🔊 Testar</button></div>' +
      '<div class="cartao form"><b>Trocar meu PIN</b>' +
      '<label>Novo PIN (6 dígitos)<input type="password" id="np1" inputmode="numeric" maxlength="6" autocomplete="new-password"></label>' +
      '<label>Repita<input type="password" id="np2" inputmode="numeric" maxlength="6" autocomplete="new-password"></label>' +
      '<p class="erro-msg" id="erroPin"></p><button class="btn" id="trocar">Trocar PIN</button></div>' +
      '<h2>Crianças</h2><div class="secao" id="criancas">' +
      lista.map(function (p) {
        return '<div class="item" data-id="' + p.id + '"><span class="ic">' + esc(p.avatar) + '</span><div class="txt"><b>' + esc(p.nome) +
          "</b><small>" + (p.ativo ? "" : '<span class="tag desligado">Desligada</span> ') +
          (p.tem_pin_curto ? "Com PIN de 4 dígitos" : "Entra só tocando no bichinho") + "</small></div>" +
          '<div class="acoes"><button class="btn peq claro" data-editar="1">Editar</button>' +
          '<button class="btn peq claro" data-pin="1">' + (p.tem_pin_curto ? "PIN" : "+ PIN") + "</button></div></div>";
      }).join("") + "</div>" +
      '<button class="btn largo" id="novaCrianca" style="margin-top:10px">+ Adicionar criança</button>' +
      '<p class="dica" style="margin:10px 4px 0">O PIN da criança é opcional; serve para um irmão não entrar no perfil do outro.</p>' +
      '<h2>Responsáveis</h2><div id="resp"><p class="dica" style="margin:0 4px">Carregando…</p></div>' +
      '<div class="rodape-admin"><span class="dica">Para entrar aqui: segure o ícone do topo por 2 segundos.</span></div>' +
      '<button class="btn largo vermelho" id="logout">Desconectar este aparelho</button>';

    var sel = $("#voz");
    function listarVozes() {
      var lista = vozesPt().sort(function (a, b) { return notaVoz(b) - notaVoz(a) || a.name.localeCompare(b.name); });
      var atual = vozEscolhida();
      sel.innerHTML = lista.length
        ? lista.map(function (v) {
            return '<option value="' + esc(v.name) + '"' + (atual && atual.name === v.name ? " selected" : "") + ">" +
              esc(v.name) + " (" + esc(v.lang) + ")</option>";
          }).join("")
        : "<option>Nenhuma voz em português neste aparelho</option>";
    }
    listarVozes();
    if (TEM_VOZ) speechSynthesis.onvoiceschanged = function () { if (document.body.contains(sel)) listarVozes(); };
    sel.onchange = function () { try { localStorage.setItem(VOZ_CHAVE, sel.value); } catch (e) {} };
    $("#testarVoz").onclick = function () {
      falar(["Muito bem! Você ganhou uma estrela.", falaVersiculo(versiculo(Object.keys(S.versiculos)[0]))]);
    };

    $("#trocar").onclick = function () {
      var a = $("#np1").value, b = $("#np2").value, er = $("#erroPin");
      if (!/^\d{6}$/.test(a)) { er.textContent = "O PIN precisa ter 6 números."; return; }
      if (a !== b) { er.textContent = "Os PINs não são iguais."; return; }
      rpc("trocar_pin_admin", { p_token: S.admin.token, p_novo: a }).then(function () {
        $("#np1").value = $("#np2").value = ""; er.textContent = ""; alert("PIN trocado.");
      }).catch(falhaAdmin);
    };
    $("#novaCrianca").onclick = function () { editarCrianca(null); };
    carregarResponsaveis($("#resp"));
    $("#criancas").onclick = function (e) {
      var b = e.target.closest("button"); if (!b) return;
      var id = b.closest(".item").dataset.id, p = S.perfis.filter(function (x) { return x.id === id; })[0];
      if (b.dataset.editar) return editarCrianca(p);
      if (p.tem_pin_curto) {
        modal.dataset.fixo = "";
        var cx = abrirModal("<h2>PIN de " + esc(p.nome) + "</h2>" +
          '<button class="btn largo" id="pinNovo">Criar um PIN novo</button>' +
          '<button class="btn largo vermelho" id="pinTirar" style="margin-top:10px">Tirar o PIN</button>' +
          '<button class="btn largo claro" id="pinCanc" style="margin-top:10px">Cancelar</button>');
        cx.querySelector("#pinCanc").onclick = fecharModal;
        cx.querySelector("#pinNovo").onclick = function () { novoPin(); };
        cx.querySelector("#pinTirar").onclick = function () {
          fecharModal();
          rpc("definir_pin_crianca", { p_token: S.admin.token, p_perfil: id, p_pin: null })
            .then(function () { return carregarFamilia(); }).then(telaAdmin).catch(falhaAdmin);
        };
        return;
      }
      novoPin();
      function novoPin() {
      pedirPin("Novo PIN de " + p.nome, 4, function (pin) {
        return rpc("definir_pin_crianca", { p_token: S.admin.token, p_perfil: id, p_pin: pin }).then(function () {
          modal.dataset.fixo = ""; fecharModal();
          return carregarFamilia().then(telaAdmin).then(function () { return null; });
        });
      });
      }
    };
    $("#logout").onclick = function () {
      if (!confirm("Desconectar? Vai precisar do e-mail e da senha para entrar de novo neste aparelho.")) return;
      if (S.admin) rpc("sair_admin", { p_token: S.admin.token }).catch(function () {});
      S.admin = null;
      sb.auth.signOut().then(function () { location.reload(); });
    };
  }

  // Responsáveis: outros e-mails com os mesmos acessos (cada um com o seu PIN).
  function carregarResponsaveis(box) {
    rpc("admin_responsaveis", { p_token: S.admin.token }).then(function (r) {
      box.innerHTML = '<div class="secao">' +
        r.responsaveis.map(function (p) {
          return '<div class="item" data-id="' + p.id + '"><span class="ic">🔒</span><div class="txt"><b>' + esc(p.nome) +
            (p.eu ? " (você)" : "") + "</b><small>" + esc(p.email || "conta da família") + "</small></div>" +
            (p.eu ? '<button class="btn peq claro" data-renomear="1">Editar nome</button>'
                  : '<button class="btn peq claro triste" data-remover="1">Remover</button>') + "</div>";
        }).join("") +
        r.convites.map(function (c) {
          return '<div class="item" data-convite="' + c.id + '"><span class="ic">💌</span><div class="txt"><b>' + esc(c.nome) +
            "</b><small>" + esc(c.email) + " · " + (c.bloqueado ? "bloqueado (código errado 5 vezes)" : "convite até " + dataCurta(c.expira_em.slice(0, 10))) +
            '</small></div><button class="btn peq claro" data-cancelar="1">Cancelar</button></div>';
        }).join("") + "</div>" +
        '<button class="btn largo claro" id="convidar" style="margin-top:10px">+ Convidar responsável</button>' +
        '<p class="dica" style="margin:10px 4px 0">A pessoa convidada entra com o próprio e-mail e senha e cria o próprio PIN. ' +
        "Ela tem os mesmos acessos que você.</p>";
      box.querySelector("#convidar").onclick = function () { convidarResponsavel(box); };
      box.querySelector(".secao").onclick = function (e) {
        var b = e.target.closest("button"); if (!b) return;
        var it = b.closest(".item");
        if (b.dataset.renomear) return renomearResponsavel(box, it.querySelector("b").textContent.replace(/ \(você\)$/, ""));
        if (b.dataset.remover) {
          if (!confirm("Remover " + it.querySelector("b").textContent + "? Essa pessoa não vai mais conseguir abrir a família.")) return;
          return rpc("remover_responsavel", { p_token: S.admin.token, p_perfil: it.dataset.id })
            .then(function () { carregarResponsaveis(box); }).catch(falhaAdmin);
        }
        if (b.dataset.cancelar) {
          return rpc("cancelar_convite", { p_token: S.admin.token, p_convite: it.dataset.convite })
            .then(function () { carregarResponsaveis(box); }).catch(falhaAdmin);
        }
      };
    }).catch(falhaAdmin);
  }
  function renomearResponsavel(box, atual) {
    modal.dataset.fixo = "";
    var cx = abrirModal('<h2 style="margin-bottom:14px">Seu nome</h2><form class="form" id="fn">' +
      '<label>Nome<input type="text" name="nome" maxlength="40" required value="' + esc(atual) + '"></label>' +
      '<span class="dica">Aparece no topo da área do responsável e em quem aprovou cada atividade.</span>' +
      '<p class="erro-msg" id="erroN"></p><button class="btn" type="submit">Salvar</button>' +
      '<button class="btn claro" type="button" id="cancN">Cancelar</button></form>');
    cx.querySelector("#cancN").onclick = fecharModal;
    cx.querySelector("#fn").onsubmit = function (e) {
      e.preventDefault();
      var bt = e.target.querySelector("button[type=submit]"); bt.disabled = true;
      rpc("renomear_responsavel", { p_token: S.admin.token, p_nome: e.target.nome.value }).then(function (n) {
        S.admin.nome = n; fecharModal(); return carregarFamilia();
      }).then(telaAdmin).catch(function (err) {
        bt.disabled = false;
        if (/expirou/i.test(msgErro(err))) { fecharModal(); return falhaAdmin(err); }
        cx.querySelector("#erroN").textContent = msgErro(err);
      });
    };
  }
  function convidarResponsavel(box) {
    modal.dataset.fixo = "";
    var cx = abrirModal('<h2 style="margin-bottom:14px">Convidar responsável</h2><form class="form" id="fr">' +
      '<label>Nome<input type="text" name="nome" maxlength="40" placeholder="Mamãe" required></label>' +
      '<label>E-mail dela(e)<input type="email" name="email" required></label>' +
      '<label>WhatsApp (opcional)<input type="tel" name="zap" inputmode="tel" placeholder="(11) 98765-4321" autocomplete="off">' +
      '<span class="dica">Para já abrir a conversa com a pessoa. Sem número, o WhatsApp pede para escolher o contato.</span></label>' +
      '<p class="erro-msg" id="erroR"></p><button class="btn" type="submit">Gerar código</button>' +
      '<button class="btn claro" type="button" id="cancR">Cancelar</button></form>');
    cx.querySelector("#cancR").onclick = fecharModal;
    cx.querySelector("#fr").onsubmit = function (e) {
      e.preventDefault();
      var f = e.target, bt = f.querySelector("button[type=submit]"), email = f.email.value.trim(), nome = f.nome.value.trim();
      var zap = f.zap.value.replace(/\D/g, "");
      if (zap && zap.length <= 11) zap = "55" + zap;  // número brasileiro sem o código do país
      if (zap && (zap.length < 12 || zap.length > 15)) { cx.querySelector("#erroR").textContent = "WhatsApp inválido. Use DDD + número."; return; }
      bt.disabled = true;
      rpc("convidar_responsavel", { p_token: S.admin.token, p_nome: f.nome.value, p_email: email }).then(function (r) {
        modal.dataset.fixo = "1";
        var c2 = abrirModal('<div class="grande">💌</div><h2>Código do convite</h2>' +
          '<div class="codigo">' + esc(r.codigo) + "</div>" +
          '<p class="sub" style="text-align:left">Passe este código para a pessoa (pessoalmente ou por mensagem). Ela faz assim:</p>' +
          '<ol class="passos"><li>Abre <b>dbtz.com.br/CaminhoDoBem</b></li><li>Digita o e-mail <b>' + esc(email) + "</b></li>" +
          "<li>Digita o código, cria a senha e o PIN dela</li></ol>" +
          '<p class="dica">O código vale 7 dias e só aparece agora. Se perder, é só convidar de novo.</p>' +
          '<a class="btn largo zap" id="zapR" target="_blank" rel="noopener">Enviar pelo WhatsApp</a>' +
          '<button class="btn largo claro" id="okR" style="margin-top:10px">Pronto</button>');
        var texto = "Oi, " + nome + "! Te convidei para o Caminho do Bem, o app das atividades das crianças.\n\n" +
          "1. Abra: " + location.origin + location.pathname.replace(/index\.html$/, "") + "\n" +
          "2. Digite o seu e-mail: " + email + "\n" +
          "3. Código do convite: " + r.codigo + "\n" +
          "4. Crie a sua senha e o seu PIN de responsável.\n\n" +
          "O código vale 7 dias. O PIN é para aprovar as atividades, as crianças não devem saber.";
        c2.querySelector("#zapR").href = "https://wa.me/" + zap + "?text=" + encodeURIComponent(texto);
        c2.querySelector("#okR").onclick = function () { modal.dataset.fixo = ""; fecharModal(); carregarResponsaveis(box); };
      }).catch(function (err) {
        bt.disabled = false;
        if (/expirou/i.test(msgErro(err))) { fecharModal(); return falhaAdmin(err); }
        cx.querySelector("#erroR").textContent = msgErro(err);
      });
    };
  }

  // Adicionar ou editar uma criança. Ao adicionar, escolhe a lista inicial.
  function editarCrianca(p) {
    modal.dataset.fixo = "";
    var novo = !p, outras = criancas(true);
    p = p || { nome: "", avatar: AVATARES[1], idade: "", ativo: true };
    var avatar = p.avatar;
    var cx = abrirModal('<h2 style="margin-bottom:14px">' + (novo ? "Adicionar criança" : "Editar " + esc(p.nome)) + "</h2>" +
      '<form class="form" id="fc">' +
      '<label>Nome<input type="text" name="nome" maxlength="40" required value="' + esc(p.nome) + '"></label>' +
      '<label>Idade<input type="number" name="idade" min="1" max="17" value="' + esc(p.idade == null ? "" : p.idade) + '"></label>' +
      '<div><label style="margin-bottom:6px">Bichinho</label><div class="avatares" id="avc">' +
      AVATARES.map(function (a) { return '<button type="button" class="' + (a === avatar ? "sel" : "") + '">' + a + "</button>"; }).join("") +
      "</div></div>" +
      (novo
        ? '<label>Atividades<select name="lista">' +
          outras.map(function (o) { return '<option value="' + o.id + '">As mesmas de ' + esc(o.nome) + "</option>"; }).join("") +
          '<option value="todas">Todas as atividades cadastradas</option>' +
          '<option value="vazia">Nenhuma (eu escolho depois)</option></select>' +
          '<span class="dica">Depois é só tocar no bichinho dela na aba Obrigações.</span></label>'
        : '<label class="check"><input type="checkbox" name="ativo"' + (p.ativo ? " checked" : "") +
          "> Ativa (aparece em \"Quem é você?\")</label>") +
      '<p class="erro-msg" id="erroC"></p>' +
      '<button class="btn" type="submit">' + (novo ? "Adicionar" : "Salvar") + "</button>" +
      '<button class="btn claro" type="button" id="cancC">Cancelar</button></form>');
    cx.querySelector("#avc").onclick = function (e) {
      var b = e.target.closest("button"); if (!b) return;
      avatar = b.textContent;
      [].forEach.call(this.children, function (x) { x.classList.toggle("sel", x === b); });
    };
    cx.querySelector("#cancC").onclick = fecharModal;
    cx.querySelector("#fc").onsubmit = function (e) {
      e.preventDefault();
      var f = e.target, bt = f.querySelector("button[type=submit]"); bt.disabled = true;
      rpc("salvar_crianca", {
        p_token: S.admin.token, p_id: novo ? null : p.id, p_nome: f.nome.value, p_avatar: avatar,
        p_idade: parseInt(f.idade.value, 10) || null, p_ativo: novo ? true : f.ativo.checked,
        p_lista: novo ? f.lista.value : null
      }).then(function () { fecharModal(); return carregarFamilia(); }).then(telaAdmin)
        .catch(function (err) {
          bt.disabled = false;
          if (/expirou/i.test(msgErro(err))) { fecharModal(); return falhaAdmin(err); }
          cx.querySelector("#erroC").textContent = msgErro(err);
        });
    };
  }

  iniciar();
})();

/* Site Catarinense Contabilidade & Gestão: menu, especialidades, tarefas do portal
   (ligadas aos trechos do vídeo), intenções do contato e formulário. Sem bibliotecas.
   Nada fica escondido esperando animação: sem JavaScript, tudo aparece aberto. */
(function () {
  "use strict";
  var raiz = document.documentElement;
  raiz.classList.add("js");
  var poucoMovimento = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  var computador = window.matchMedia("(min-width: 900px)");

  /* Um tema só: a escolha de tema guardada pelo site antigo não vale mais */
  try {
    localStorage.removeItem("tema");
  } catch (e) {
    /* sem armazenamento */
  }

  /* Ano no rodapé */
  var ano = document.getElementById("ano");
  if (ano) ano.textContent = String(new Date().getFullYear());

  /* Menu no celular */
  var menu = document.getElementById("menu");
  var abrir = document.getElementById("abrir-menu");
  function fecharMenu() {
    if (!menu || !abrir) return;
    menu.classList.remove("aberto");
    abrir.setAttribute("aria-expanded", "false");
    abrir.setAttribute("aria-label", "Abrir o menu");
  }
  if (menu && abrir) {
    abrir.addEventListener("click", function () {
      var aberto = menu.classList.toggle("aberto");
      abrir.setAttribute("aria-expanded", aberto ? "true" : "false");
      abrir.setAttribute("aria-label", aberto ? "Fechar o menu" : "Abrir o menu");
    });
    menu.addEventListener("click", function (e) {
      if (e.target && e.target.closest && e.target.closest("a")) fecharMenu();
    });
    document.addEventListener("keydown", function (e) {
      if (e.key === "Escape" && menu.classList.contains("aberto")) {
        fecharMenu();
        abrir.focus();
      }
    });
  }

  /* Seção atual destacada no menu */
  var links = Array.prototype.slice.call(document.querySelectorAll('.menu a[href^="#"]'));
  if ("IntersectionObserver" in window && links.length) {
    var porId = {};
    links.forEach(function (a) {
      porId[a.getAttribute("href").slice(1)] = a;
    });
    var obsMenu = new IntersectionObserver(
      function (entradas) {
        entradas.forEach(function (en) {
          var a = porId[en.target.id];
          if (a && en.isIntersecting) {
            links.forEach(function (l) {
              l.classList.remove("ativo");
              l.removeAttribute("aria-current");
            });
            a.classList.add("ativo");
            a.setAttribute("aria-current", "true");
          }
        });
      },
      { rootMargin: "-45% 0px -50% 0px" },
    );
    Object.keys(porId).forEach(function (id) {
      var s = document.getElementById(id);
      if (s) obsMenu.observe(s);
    });
  }

  /* Especialidades: no computador, uma escolha de cada vez; no celular, cada seção abre e fecha */
  var botoesEscolha = Array.prototype.slice.call(document.querySelectorAll(".escolha-botao"));
  function mostrarEscolha(botao, aberto) {
    var painel = document.getElementById(botao.getAttribute("aria-controls"));
    botao.setAttribute("aria-expanded", aberto ? "true" : "false");
    if (painel) painel.hidden = !aberto;
  }
  function ajustarEscolhas() {
    if (!computador.matches) return;
    // No computador fica sempre exatamente uma aberta
    var abertas = botoesEscolha.filter(function (b) {
      return b.getAttribute("aria-expanded") === "true";
    });
    var manter = abertas[abertas.length - 1] || botoesEscolha[0];
    botoesEscolha.forEach(function (b) {
      mostrarEscolha(b, b === manter);
    });
  }
  if (botoesEscolha.length) {
    botoesEscolha.forEach(function (b, i) {
      mostrarEscolha(b, i === 0);
      b.addEventListener("click", function () {
        if (computador.matches) {
          botoesEscolha.forEach(function (outro) {
            mostrarEscolha(outro, outro === b);
          });
        } else {
          mostrarEscolha(b, b.getAttribute("aria-expanded") !== "true");
        }
      });
    });
    if (computador.addEventListener) computador.addEventListener("change", ajustarEscolhas);
  }

  /* Catarinense Tech: o vídeo de demonstração (computador) e as telas do celular.
     O vídeo só baixa e toca quando aparece na tela e pausa quando sai; com pouco
     movimento ou economia de dados fica a imagem de capa e o botão deixa tocar.
     Cada tarefa leva ao trecho dela no vídeo e troca a tela do celular. */
  var video = document.getElementById("portal-video");
  var controle = document.getElementById("video-controle");
  var tarefas = Array.prototype.slice.call(document.querySelectorAll(".tarefa"));
  var celular = document.querySelector(".demonstracao-celular");
  var telas = Array.prototype.slice.call(document.querySelectorAll(".demonstracao-celular img"));
  var economia = !!(navigator.connection && navigator.connection.saveData);
  var pausadoPelaPessoa = poucoMovimento || economia;

  function marcarTarefa(nome) {
    tarefas.forEach(function (t) {
      t.setAttribute("aria-pressed", t.getAttribute("data-tarefa") === nome ? "true" : "false");
    });
    telas.forEach(function (img) {
      img.hidden = img.getAttribute("data-tela") !== nome;
    });
  }
  function tocar() {
    if (!video) return;
    var p = video.play();
    if (p && p.catch) p.catch(atualizarControle);
  }
  function atualizarControle() {
    if (!video || !controle) return;
    var parado = video.paused;
    controle.classList.toggle("pausado", parado);
    controle.setAttribute("aria-label", parado ? "Tocar a demonstração do portal" : "Pausar a demonstração do portal");
  }
  if (video && controle && typeof video.play === "function") {
    controle.hidden = false;
    // Sem o script ficam os controles do navegador; com ele, o botão próprio
    video.removeAttribute("controls");
    // A capa só baixa onde o vídeo aparece (computador e tablet); no celular fica a tela do celular
    var capa = video.getAttribute("data-capa");
    if (capa && window.matchMedia) {
      var largo = window.matchMedia("(min-width: 720px)");
      var porCapa = function () {
        if (largo.matches && !video.getAttribute("poster")) video.setAttribute("poster", capa);
      };
      porCapa();
      if (largo.addEventListener) largo.addEventListener("change", porCapa);
      else if (largo.addListener) largo.addListener(porCapa);
    }
    video.addEventListener("play", atualizarControle);
    video.addEventListener("pause", atualizarControle);
    // Fim do vídeo: volta ao começo (sem repetir sozinho se a pessoa pausou)
    video.addEventListener("ended", function () {
      video.currentTime = 0;
      if (!pausadoPelaPessoa) tocar();
    });
    // Enquanto toca, a tarefa do trecho atual fica marcada
    video.addEventListener("timeupdate", function () {
      if (video.paused) return;
      var t = video.currentTime;
      tarefas.forEach(function (b) {
        var ini = Number(b.getAttribute("data-inicio"));
        var fim = Number(b.getAttribute("data-fim"));
        if (t >= ini && t < fim && b.getAttribute("aria-pressed") !== "true") marcarTarefa(b.getAttribute("data-tarefa"));
      });
    });
    controle.addEventListener("click", function () {
      if (video.paused) {
        pausadoPelaPessoa = false;
        tocar();
      } else {
        pausadoPelaPessoa = true;
        video.pause();
      }
    });
    atualizarControle();
    if ("IntersectionObserver" in window) {
      new IntersectionObserver(
        function (entradas) {
          if (entradas[0].isIntersecting) {
            if (!pausadoPelaPessoa) tocar();
          } else if (!video.paused) {
            video.pause();
          }
        },
        { threshold: 0.35 },
      ).observe(video);
    } else if (!pausadoPelaPessoa) {
      tocar();
    }
  }
  tarefas.forEach(function (b) {
    b.addEventListener("click", function () {
      marcarTarefa(b.getAttribute("data-tarefa"));
      // No computador (vídeo à mostra), leva ao trecho da tarefa e toca: foi a pessoa que pediu
      if (video && video.offsetParent !== null) {
        video.currentTime = Number(b.getAttribute("data-inicio"));
        pausadoPelaPessoa = false;
        tocar();
      } else if (celular) {
        // No celular a tela fica abaixo das tarefas: rola só o necessário para ela aparecer inteira
        celular.scrollIntoView({ block: "nearest", behavior: poucoMovimento ? "auto" : "smooth" });
      }
    });
  });

  /* Contato: "Quero abrir uma empresa" e "Quero trocar de contador" preenchem o assunto
     do formulário e deixam o WhatsApp do escritório com a mesma intenção */
  var form = document.getElementById("formulario-contato");
  var intencoes = Array.prototype.slice.call(document.querySelectorAll(".intencao"));
  var whatsEscritorio = document.getElementById("whats-escritorio");
  var whatsPadrao = whatsEscritorio ? whatsEscritorio.getAttribute("href") : "";
  var tituloForm = document.getElementById("titulo-formulario");
  function limparIntencoes() {
    intencoes.forEach(function (i) {
      i.setAttribute("aria-pressed", "false");
    });
    if (whatsEscritorio) whatsEscritorio.setAttribute("href", whatsPadrao);
    if (tituloForm) tituloForm.textContent = "Pedir uma proposta";
  }
  intencoes.forEach(function (botao) {
    botao.addEventListener("click", function () {
      var assunto = botao.getAttribute("data-assunto");
      intencoes.forEach(function (i) {
        i.setAttribute("aria-pressed", i === botao ? "true" : "false");
      });
      if (form && form.elements.assunto) form.elements.assunto.value = assunto;
      if (tituloForm) tituloForm.textContent = botao.querySelector("strong").textContent;
      if (whatsEscritorio) whatsEscritorio.setAttribute("href", "https://wa.me/5563992969763?text=" + encodeURIComponent(botao.getAttribute("data-mensagem")));
      if (form && form.elements.nome) {
        form.elements.nome.focus({ preventScroll: true });
        form.scrollIntoView({ block: "start", behavior: poucoMovimento ? "auto" : "smooth" });
      }
    });
  });

  /* Atalho flutuante do WhatsApp: só quando não há outro WhatsApp à vista
     (botão do topo, especialidades, escritório e contato têm os seus) */
  var flutuante = document.getElementById("whats-flutuante");
  var comWhats = ["falar-contador", "especialidades", "escritorio", "contato"]
    .map(function (id) {
      return document.getElementById(id);
    })
    .filter(Boolean);
  if (flutuante && comWhats.length && "IntersectionObserver" in window) {
    var aVista = new Map();
    comWhats.forEach(function (el) {
      aVista.set(el, el.id === "falar-contador");
    });
    var obsWhats = new IntersectionObserver(function (entradas) {
      entradas.forEach(function (en) {
        aVista.set(en.target, en.isIntersecting);
      });
      var algum = false;
      aVista.forEach(function (v) {
        if (v) algum = true;
      });
      flutuante.hidden = algum;
    });
    comWhats.forEach(function (el) {
      obsWhats.observe(el);
    });
  }

  /* Formulário de contato: envia pelo servidor do portal para o e-mail do escritório.
     Obrigatórios: nome, assunto e um canal de resposta (WhatsApp ou e-mail).
     Se o envio não der certo, oferece o WhatsApp e o e-mail com a mensagem já escrita. */
  if (form) {
    var inicioForm = Date.now();
    var status = document.getElementById("formulario-status");
    var alternativa = document.getElementById("formulario-alternativa");
    var botao = form.querySelector('button[type="submit"]');
    var valor = function (nome) {
      var c = form.elements[nome];
      return c ? String(c.value || "").trim() : "";
    };
    var emailValido = function (v) {
      return /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(v);
    };
    var telefoneValido = function (v) {
      return /^[\d\s()+.-]{8,30}$/.test(v) && v.replace(/\D/g, "").length >= 8;
    };
    var avisar = function (texto, tipo) {
      status.textContent = texto;
      status.className = "formulario-status" + (tipo ? " " + tipo : "");
    };
    var marcar = function (nome, ok) {
      form.elements[nome].setAttribute("aria-invalid", ok ? "false" : "true");
    };
    var mensagemFinal = function () {
      return valor("mensagem") || "Quero conversar sobre: " + valor("assunto") + ".";
    };
    var montarAlternativas = function () {
      var texto =
        "Olá! Vim pelo site da Catarinense Contabilidade.\n" +
        "Nome: " + valor("nome") + "\n" +
        (valor("empresa") ? "Empresa: " + valor("empresa") + "\n" : "") +
        "Assunto: " + valor("assunto") + "\n\n" + mensagemFinal();
      document.getElementById("alternativa-whats").href = "https://wa.me/5563992969763?text=" + encodeURIComponent(texto);
      document.getElementById("alternativa-email").href =
        "mailto:onguaresescontato@gmail.com?subject=" + encodeURIComponent("Contato pelo site — " + valor("assunto")) + "&body=" + encodeURIComponent(texto);
      alternativa.hidden = false;
    };
    // O aviso de campo errado some assim que a pessoa corrige
    form.addEventListener("input", function (e) {
      if (e.target && e.target.getAttribute && e.target.getAttribute("aria-invalid") === "true") {
        e.target.setAttribute("aria-invalid", "false");
        if (e.target.name === "telefone" || e.target.name === "email") {
          marcar("telefone", true);
          marcar("email", true);
        }
      }
    });
    form.addEventListener("submit", function (e) {
      e.preventDefault();
      var nomeOk = valor("nome").length >= 2;
      var tel = valor("telefone");
      var email = valor("email");
      var telOk = !tel || telefoneValido(tel);
      var emailOk = !email || emailValido(email);
      var temCanal = (tel && telOk) || (email && emailOk);
      marcar("nome", nomeOk);
      marcar("telefone", telOk && (temCanal || !!email));
      marcar("email", emailOk && (temCanal || !!tel));
      if (!nomeOk) {
        avisar("Falta o seu nome.", "erro");
        form.elements.nome.focus();
        return;
      }
      if (!telOk) {
        avisar("Confira o WhatsApp ou telefone: use só números, espaços, parênteses e traço, com o DDD.", "erro");
        form.elements.telefone.focus();
        return;
      }
      if (!emailOk) {
        avisar("Confira o e-mail: ele parece incompleto.", "erro");
        form.elements.email.focus();
        return;
      }
      if (!temCanal) {
        avisar("Deixe um WhatsApp ou um e-mail para a resposta.", "erro");
        form.elements.telefone.focus();
        return;
      }
      if (!form.elements.consentimento.checked) {
        avisar("Marque a concordância com o uso dos dados para podermos responder.", "erro");
        form.elements.consentimento.focus();
        return;
      }
      botao.disabled = true;
      avisar("Enviando…", "enviando");
      alternativa.hidden = true;
      var dados = {
        nome: valor("nome"),
        email: email,
        telefone: tel,
        empresa: valor("empresa"),
        assunto: valor("assunto"),
        mensagem: mensagemFinal(),
        consentimento: true,
        site: valor("site"),
        tempo: Date.now() - inicioForm,
      };
      fetch(form.getAttribute("data-api"), {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(dados),
      })
        .then(function (r) {
          return r
            .json()
            .catch(function () {
              return {};
            })
            .then(function (j) {
              return { ok: r.ok, j: j };
            });
        })
        .then(function (res) {
          if (res.ok && res.j && res.j.ok) {
            avisar("Mensagem enviada. Vamos responder pelo " + (tel ? "WhatsApp" : "e-mail") + " informado.", "ok");
            form.reset();
            limparIntencoes();
            inicioForm = Date.now();
          } else {
            avisar((res.j && res.j.mensagem) || "Não foi possível enviar por aqui agora. Use um dos botões abaixo: a mensagem já vai escrita.", "erro");
            montarAlternativas();
          }
        })
        .catch(function () {
          avisar("Não foi possível enviar por aqui agora. Use um dos botões abaixo: a mensagem já vai escrita.", "erro");
          montarAlternativas();
        })
        .then(function () {
          botao.disabled = false;
        });
    });
  }
})();

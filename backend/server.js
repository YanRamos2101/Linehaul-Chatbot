require('dotenv').config({
    path: './atlas.env'
});

const path = require("path");
const express = require("express");
const mongoose = require("mongoose");
const cors = require("cors");
const crypto = require("crypto");
const ExcelJS = require("exceljs");
const Movimento = require("./models/movimento");
const Operador = require("./models/operador");
const Industria = require("./models/industria");
const Descarga = require("./models/descarga");
const { normalizarPlaca, placaValida } = require("./models/descarga");
const Produto = require("./models/produto");
const Ajudante = require("./models/ajudante");
const RepackCaixa = require("./models/repackCaixa");
const RepackDespejo = require("./models/repackDespejo");
const { lerItens } = require("./leitorPlanilha");

const app = express();

app.use(cors());
// Limite maior para aceitar a foto em Base64 (padrão é 100KB)
app.use(express.json({ limit: "10mb" }));

// ====================================
// SESSAO E CONTROLE DE ACESSO
// ====================================
const SESSAO_SEGREDO = process.env.SESSAO_SEGREDO;
const SESSAO_HORAS = 12;

if (!SESSAO_SEGREDO || SESSAO_SEGREDO.length < 32) {
    console.error("❌ SESSAO_SEGREDO ausente ou com menos de 32 caracteres no atlas.env");
    process.exit(1);
}

app.set("trust proxy", 1);

function iguaisSeguro(a, b) {
    const ha = crypto.createHash("sha256").update(String(a)).digest();
    const hb = crypto.createHash("sha256").update(String(b)).digest();
    return crypto.timingSafeEqual(ha, hb);
}

function assinarSessao(payload) {
    return crypto
        .createHmac("sha256", SESSAO_SEGREDO)
        .update(payload)
        .digest("base64url");
}

function criarSessao(nivel) {
    const payload = Buffer.from(
        JSON.stringify({
            nivel: nivel,
            expira: Date.now() + SESSAO_HORAS * 3600 * 1000
        })
    ).toString("base64url");

    return payload + "." + assinarSessao(payload);
}

function lerSessao(valor) {
    if (!valor) return null;

    const partes = String(valor).split(".");
    if (partes.length !== 2) return null;

    const payload = partes[0];
    const assinatura = partes[1];

    if (!iguaisSeguro(assinatura, assinarSessao(payload))) return null;

    let dados;

    try {
        dados = JSON.parse(Buffer.from(payload, "base64url").toString());
    } catch (e) {
        return null;
    }

    if (!dados.expira || Date.now() > dados.expira) return null;

    return dados;
}

function lerCookies(req) {
    const cookies = {};
    const bruto = req.headers.cookie;

    if (!bruto) return cookies;

    bruto.split(";").forEach(function (parte) {
        const i = parte.indexOf("=");
        if (i === -1) return;
        cookies[parte.slice(0, i).trim()] = decodeURIComponent(
            parte.slice(i + 1).trim()
        );
    });

    return cookies;
}

function exigirSessao(...niveis) {
    return function (req, res, next) {
        const sessao = lerSessao(lerCookies(req).sessao);

        if (!sessao) {
            return res.status(401).json({
                sucesso: false,
                erro: "Sessao expirada ou inexistente."
            });
        }

        if (niveis.length && niveis.indexOf(sessao.nivel) === -1) {
            return res.status(403).json({
                sucesso: false,
                erro: "Sem permissao para esta acao."
            });
        }

        req.sessao = sessao;
        next();
    };
}

// Protecao das paginas HTML: sem sessao, redireciona para o login
const ARQUIVOS_LIVRES = [
    "/login.html",
    "/login.css",
    "/login.js",
    "/logo.png",
    "/favicon.ico"
];

app.use(function (req, res, next) {
    const ehPagina = req.path === "/" || req.path.endsWith(".html");

    if (!ehPagina) return next();
    if (ARQUIVOS_LIVRES.indexOf(req.path) !== -1) return next();
    if (lerSessao(lerCookies(req).sessao)) return next();

    return res.redirect(
        "/login.html?voltar=" + encodeURIComponent(req.originalUrl)
    );
});

app.use(
    express.static(
        path.join(__dirname, "../frontend")
    )
);

mongoose.connect(process.env.MONGODB_URI)
    .then(() => {
        console.log("✅ MongoDB conectado");
    })
    .catch((err) => {
        console.error("❌ Erro ao conectar:", err);
    });

// ====================================
// CAMPOS PERMITIDOS
// ====================================
// NOTA: ehRecarga NÃO está aqui de propósito — o servidor é a única
// fonte da verdade para esse campo, evitando que o cliente o falsifique.
const CAMPOS_PERMITIDOS = [
    "motorista", "placa", "cdd", "nf",
    "InicioCarregamento", "FimCarregamento", "Saida", "Chegada",
    "InicioDescarga", "FimDescarga", "FimConferencia", "Retorno",
    "statusEtapa", "observacao", "foto"
];

// ====================================
// FUSO HORARIO
// O servidor roda em UTC. "Hoje" precisa ser o dia de Brasilia,
// senao o dia comeca as 21h da vespera e a contagem infla.
// ====================================
const FUSO_BR_OFFSET_MS = 3 * 3600 * 1000;

function limitesDoDiaBRT(referencia) {
    const base = referencia ? new Date(referencia) : new Date();
    const parede = new Date(base.getTime() - FUSO_BR_OFFSET_MS);

    const inicio = new Date(
        Date.UTC(
            parede.getUTCFullYear(),
            parede.getUTCMonth(),
            parede.getUTCDate()
        ) + FUSO_BR_OFFSET_MS
    );

    return { inicio: inicio, fim: new Date(inicio.getTime() + 86400000 - 1) };
}

function inicioDoDiaBRT(dataTexto) {
    const partes = String(dataTexto).split("-").map(Number);

    return new Date(
        Date.UTC(partes[0], partes[1] - 1, partes[2]) + FUSO_BR_OFFSET_MS
    );
}

function filtrarCampos(corpo) {
    const dados = {};

    CAMPOS_PERMITIDOS.forEach(campo => {
        if (corpo[campo] !== undefined) {
            dados[campo] = corpo[campo];
        }
    });

    return dados;
}

// ====================================
// ROTAS BASICAS
// ====================================
// Health check: fora do bloqueio de paginas porque nao termina em .html
app.get("/health", (req, res) => {
    res.json({ sucesso: true, servico: "linehaul" });
});

// ====================================
// MOVIMENTOS
// ====================================

// POST /movimentos
app.post("/movimentos", exigirSessao("operacao", "lideranca"), async (req, res) => {
    try {
        const dados = filtrarCampos(req.body);

        // 🔁 Detecção de recarga: 2ª+ viagem para o mesmo CDD no mesmo dia
                if (dados.cdd) {
            const { inicio: inicioDoDia, fim: fimDoDia } = limitesDoDiaBRT();

            const viagensHoje = await Movimento.countDocuments({
                cdd: dados.cdd,
                criadoEm: { $gte: inicioDoDia, $lte: fimDoDia }
            });

            if (viagensHoje > 0) {
                dados.ehRecarga = true;
            }
        }

        const movimento = await Movimento.create(dados);

        res.status(201).json({
            sucesso: true,
            dados: movimento
        });
    } catch (erro) {
        console.error(erro);
        res.status(500).json({
            sucesso: false,
            erro: erro.message
        });
    }
});

// GET /movimentos
app.get("/movimentos", exigirSessao("lideranca"), async (req, res) => {
    try {
        const movimentos = await Movimento.find().sort({ criadoEm: -1 });
        res.json(movimentos);
    } catch (erro) {
        res.status(500).json({ erro: erro.message });
    }
});

// GET /movimentos/nf/:nf  (antes de /movimentos/:id por clareza)
app.get("/movimentos/nf/:nf", exigirSessao("operacao", "lideranca"), async (req, res) => {
    try {
        const viagem = await Movimento.findOne({ nf: req.params.nf });

        if (!viagem) {
            return res.status(404).json({
                sucesso: false,
                erro: "Viagem não encontrada"
            });
        }

        res.json(viagem);
    } catch (erro) {
        res.status(500).json({ erro: erro.message });
    }
});

// GET /movimentos/:id
app.get("/movimentos/:id", exigirSessao("operacao", "lideranca"), async (req, res) => {
    try {
        const movimento = await Movimento.findById(req.params.id);

        if (!movimento) {
            return res.status(404).json({
                sucesso: false,
                erro: "Viagem não encontrada"
            });
        }

        res.json(movimento);
    } catch (erro) {
        res.status(500).json({
            sucesso: false,
            erro: erro.message
        });
    }
});

// PUT /movimentos/:id
app.put("/movimentos/:id", exigirSessao("operacao", "lideranca"), async (req, res) => {
    try {
        const atual = await Movimento.findById(req.params.id)
            .select("fechadaAutomaticamente statusEtapa");

        if (!atual) {
            return res.status(404).json({
                sucesso: false,
                erro: "Viagem não encontrada"
            });
        }

        if (atual.fechadaAutomaticamente) {
            return res.status(409).json({
                sucesso: false,
                erro: "Viagem encerrada automaticamente por inatividade.",
                dados: { fechadaAutomaticamente: true }
            });
        }

        const movimento = await Movimento.findByIdAndUpdate(
            req.params.id,
            filtrarCampos(req.body),
            {
                new: true,
                runValidators: true
            }
        );

        if (!movimento) {
            return res.status(404).json({
                sucesso: false,
                erro: "Viagem não encontrada"
            });
        }

        res.json({
            sucesso: true,
            dados: movimento
        });
    } catch (erro) {
        res.status(500).json({
            sucesso: false,
            erro: erro.message
        });
    }
});

// DELETE /movimentos/:id
app.delete("/movimentos/:id", exigirSessao("operacao", "lideranca"), async (req, res) => {
    try {
        const movimento = await Movimento.findById(req.params.id);

        if (!movimento) {
            return res.status(404).json({
                sucesso: false,
                erro: "Viagem não encontrada"
            });
        }

        // A viagem só pode ser excluída antes da Saída ser registrada
        // (statusEtapa 4 em diante significa caminhão já saiu do CDD).
        if (req.sessao.nivel !== "lideranca" && movimento.statusEtapa >= 4) {
            console.log(
                "🗑️ Exclusão negada: " + movimento.motorista +
                " (" + movimento.placa + ") já teve saída registrada, etapa " +
                movimento.statusEtapa
            );

            return res.status(403).json({
                sucesso: false,
                erro: "A viagem já teve a saída registrada e não pode mais ser excluída."
            });
        }

        await Movimento.deleteOne({ _id: movimento._id });

        console.log(
            "🗑️ Viagem excluída por " + req.sessao.nivel + ": " +
            movimento.motorista + " (" + movimento.placa + ") CDD " + movimento.cdd
        );

        res.json({
            sucesso: true,
            dados: { _id: movimento._id }
        });
    } catch (erro) {
        res.status(500).json({
            sucesso: false,
            erro: erro.message
        });
    }
});

// ====================================
// FILTRO DE VIAGENS (usado por /consultas e /exportar)
// ====================================
function montarFiltroViagem(query) {
    const filtro = {};

    if (query.nf) {
        filtro.nf = String(query.nf).trim();
    }

    if (query.placa) {
        filtro.placa = String(query.placa)
            .trim()
            .toUpperCase()
            .replace(/[^A-Z0-9]/g, "");
    }

    if (query.motorista) {
        const termo = String(query.motorista)
            .replace(/[-\/\\^$*+?.()|[\]{}]/g, "\\$&");

        filtro.motorista = new RegExp(termo, "i");
    }

    // Periodo por data de criacao da viagem
    if (query.de || query.ate) {
        filtro.criadoEm = {};

        if (query.de) {
            const de = inicioDoDiaBRT(query.de);

            if (de && !isNaN(de.getTime())) {
                filtro.criadoEm.$gte = de;
            }
        }

        if (query.ate) {
            const ate = inicioDoDiaBRT(query.ate);

            if (ate && !isNaN(ate.getTime())) {
                filtro.criadoEm.$lte = new Date(ate.getTime() + 86400000 - 1);
            }
        }

        if (Object.keys(filtro.criadoEm).length === 0) {
            delete filtro.criadoEm;
        }
    }

    return filtro;
}

// GET /consultas
app.get("/consultas", exigirSessao("lideranca"), async (req, res) => {
    try {
        const viagens = await Movimento
            .find(montarFiltroViagem(req.query))
            .sort({ criadoEm: -1 });

        res.json(viagens);
    } catch (erro) {
        res.status(500).json({ erro: erro.message });
    }
});

// GET /exportar
app.get("/exportar", exigirSessao("lideranca"), async (req, res) => {
    try {
        const viagens = await Movimento
            .find(montarFiltroViagem(req.query))
            .sort({ criadoEm: -1 });

        const workbook = new ExcelJS.Workbook();
        const sheet = workbook.addWorksheet("Viagens");

        sheet.columns = [
            { header: "Motorista", key: "motorista", width: 25 },
            { header: "Placa", key: "placa", width: 15 },
            { header: "CDD", key: "cdd", width: 15 },
            { header: "NF", key: "nf", width: 15 },
            { header: "Status", key: "statusEtapa", width: 20 },
            { header: "Recarga", key: "ehRecarga", width: 10 },
            { header: "Início Carregamento", key: "inicio", width: 25 },
            { header: "Fim Carregamento", key: "fim", width: 25 },
            { header: "Saída", key: "saida", width: 25 },
            { header: "Chegada", key: "chegada", width: 25 },
            { header: "Retorno", key: "retorno", width: 25 }
        ];

        viagens.forEach(v => {
            sheet.addRow({
                motorista: v.motorista,
                placa: v.placa,
                cdd: v.cdd,
                nf: v.nf,
                statusEtapa: v.statusEtapa,
                ehRecarga: v.ehRecarga ? "Sim" : "Não",
                inicio: v.InicioCarregamento?.dataHora,
                fim: v.FimCarregamento?.dataHora,
                saida: v.Saida?.dataHora,
                chegada: v.Chegada?.dataHora,
                retorno: v.Retorno?.dataHora
            });
        });

        res.setHeader(
            "Content-Type",
            "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
        );
        res.setHeader(
            "Content-Disposition",
            "attachment; filename=viagens.xlsx"
        );

        await workbook.xlsx.write(res);
        res.end();
    } catch (erro) {
        res.status(500).json({ erro: erro.message });
    }
});


// ====================================
// RESUMO DA HOME
// ====================================
app.get("/resumo", exigirSessao("operacao", "lideranca"), async (req, res) => {
    try {
        const { inicio: inicioDoDia, fim: fimDoDia } = limitesDoDiaBRT();

        const [viagensHoje, viagensAbertas, descargasHoje, descargasAbertas] =
            await Promise.all([
                Movimento.countDocuments({
                    criadoEm: { $gte: inicioDoDia, $lte: fimDoDia }
                }),
                Movimento.countDocuments({
                    criadoEm: { $gte: inicioDoDia, $lte: fimDoDia },
                    statusEtapa: { $lt: 10 }
                }),
                Descarga.countDocuments({
                    inicio: { $gte: inicioDoDia, $lte: fimDoDia }
                }),
                Descarga.countDocuments({
                    status: "em_andamento"
                })
            ]);

        res.json({
            sucesso: true,
            atualizadoEm: new Date().toISOString(),
            viagensHoje: viagensHoje,
            viagensAbertas: viagensAbertas,
            descargasHoje: descargasHoje,
            descargasAbertas: descargasAbertas
        });
    } catch (erro) {
        res.status(500).json({
            sucesso: false,
            erro: erro.message
        });
    }
});

// ====================================
// CADASTROS (operadores e industrias)
// ====================================
function registrarCadastros(rota, Modelo, rotulo) {

    // GET /operadores            -> apenas ativos
    // GET /operadores?todos=1    -> inclui inativos (uso da lideranca)
    app.get(
        "/" + rota,
        exigirSessao("operacao", "lideranca"),
        async (req, res) => {
            try {
                const filtro = {};

                if (req.query.todos !== "1") {
                    filtro.ativo = true;
                }

                const lista = await Modelo.find(filtro)
                    .select("nome matricula turno sigla ativo")
                    .sort({ nome: 1 });

                res.json(lista);
            } catch (erro) {
                res.status(500).json({ erro: erro.message });
            }
        }
    );

    app.post(
        "/" + rota,
        exigirSessao("lideranca"),
        async (req, res) => {
            try {
                const nome = String(req.body.nome || "").trim();

                if (!nome) {
                    return res.status(400).json({
                        sucesso: false,
                        erro: `Informe o nome do ${rotulo}`
                    });
                }

                const criado = await Modelo.create(req.body);

                res.status(201).json({
                    sucesso: true,
                    dados: criado
                });
            } catch (erro) {
                if (erro.code === 11000) {
                    return res.status(409).json({
                        sucesso: false,
                        erro: `Ja existe um ${rotulo} com esse nome`
                    });
                }

                res.status(500).json({
                    sucesso: false,
                    erro: erro.message
                });
            }
        }
    );

    app.put(
        "/" + rota + "/:id",
        exigirSessao("lideranca"),
        async (req, res) => {
            try {
                const atualizado = await Modelo.findByIdAndUpdate(
                    req.params.id,
                    req.body,
                    {
                        new: true,
                        runValidators: true
                    }
                );

                if (!atualizado) {
                    return res.status(404).json({
                        sucesso: false,
                        erro: `${rotulo} nao encontrado`
                    });
                }

                res.json({
                    sucesso: true,
                    dados: atualizado
                });
            } catch (erro) {
                if (erro.code === 11000) {
                    return res.status(409).json({
                        sucesso: false,
                        erro: `Ja existe um ${rotulo} com esse nome`
                    });
                }

                res.status(500).json({
                    sucesso: false,
                    erro: erro.message
                });
            }
        }
    );
}

registrarCadastros("operadores", Operador, "operador");
registrarCadastros("industrias", Industria, "industria");

// ====================================
// DESCARGAS DE VEICULOS
// ====================================

// GET /descargas/export  (antes de /descargas por causa da ordem de rotas)
app.get("/descargas/export", exigirSessao("lideranca"), async (req, res) => {
    try {
        const filtro = montarFiltroDescarga(req.query);
        const lista = await Descarga.find(filtro).sort({ inicio: -1 });

        const workbook = new ExcelJS.Workbook();
        const sheet = workbook.addWorksheet("Descargas");

        sheet.columns = [
            { header: "Operador", key: "operadorNome", width: 25 },
            { header: "Placa", key: "placa", width: 12 },
            { header: "Industria", key: "industriaNome", width: 25 },
            { header: "Inicio", key: "inicio", width: 22 },
            { header: "Fim", key: "fim", width: 22 },
            { header: "Duracao (min)", key: "duracaoMin", width: 14 },
            { header: "Status", key: "status", width: 16 },
            { header: "Observacao", key: "observacao", width: 40 }
        ];

        lista.forEach(function (d) {
            sheet.addRow({
                operadorNome: d.operadorNome,
                placa: d.placa,
                industriaNome: d.industriaNome,
                inicio: d.inicio ? formatarDataExcel(d.inicio) : "",
                fim: d.fim ? formatarDataExcel(d.fim) : "",
                duracaoMin: d.duracaoMin,
                status: d.status === "finalizado" ? "Finalizado" : "Em andamento",
                observacao: d.observacao || ""
            });
        });

        res.setHeader(
            "Content-Type",
            "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
        );
        res.setHeader(
            "Content-Disposition",
            "attachment; filename=descargas.xlsx"
        );

        await workbook.xlsx.write(res);
        res.end();
    } catch (erro) {
        res.status(500).json({ erro: erro.message });
    }
});

// GET /descargas?status=&placa=&industria=&operador=&de=&ate=
app.get("/descargas", exigirSessao("operacao", "lideranca"), async (req, res) => {
    try {
        const filtro = montarFiltroDescarga(req.query);
        const lista = await Descarga.find(filtro).sort({ inicio: -1 });
        res.json(lista);
    } catch (erro) {
        res.status(500).json({ erro: erro.message });
    }
});

// POST /descargas/iniciar
app.post("/descargas/iniciar", exigirSessao("operacao", "lideranca"), async (req, res) => {
    try {
        const placa = normalizarPlaca(req.body.placa);

        if (!placaValida(placa)) {
            return res.status(400).json({
                sucesso: false,
                erro: "Placa invalida. Use o formato ABC1D23 ou ABC1234."
            });
        }

        const industriaNome = String(
            req.body.industriaNome || req.body.industria || ""
        ).trim();

        if (!industriaNome) {
            return res.status(400).json({
                sucesso: false,
                erro: "Informe a industria."
            });
        }

        let operador = null;

        if (req.body.operador) {
            operador = await Operador.findById(req.body.operador);
        } else if (req.body.operadorNome) {
            operador = await Operador.findOne({
                nomeNormalizado: String(req.body.operadorNome).trim().toUpperCase()
            });
        }

        if (!operador) {
            return res.status(400).json({
                sucesso: false,
                erro: "Operador nao encontrado."
            });
        }

        if (!operador.ativo) {
            return res.status(400).json({
                sucesso: false,
                erro: "Operador inativo. Procure a lideranca."
            });
        }

        // Bloqueio de duplicidade: uma descarga aberta por placa
        const aberta = await Descarga.findOne({
            placa: placa,
            status: "em_andamento"
        });

        if (aberta) {
            return res.status(409).json({
                sucesso: false,
                erro: "Ja existe uma descarga em andamento para a placa " + placa + ".",
                dados: aberta
            });
        }

        const industria = await Industria.findOne({
            nomeNormalizado: industriaNome
                .normalize("NFD")
                .replace(/[\u0300-\u036f]/g, "")
                .replace(/\s+/g, " ")
                .trim()
                .toUpperCase()
        });

        // Horario sempre do servidor, nunca do celular
        const descarga = await Descarga.create({
            operador: operador._id,
            operadorNome: operador.nome,
            placa: placa,
            industria: industria ? industria._id : null,
            industriaNome: industria ? industria.nome : industriaNome,
            inicio: new Date(),
            status: "em_andamento"
        });

        res.status(201).json({
            sucesso: true,
            dados: descarga
        });
    } catch (erro) {
        if (erro.code === 11000) {
            return res.status(409).json({
                sucesso: false,
                erro: "Ja existe uma descarga em andamento para essa placa."
            });
        }

        res.status(500).json({
            sucesso: false,
            erro: erro.message
        });
    }
});

// PATCH /descargas/:id/finalizar
app.patch("/descargas/:id/finalizar", exigirSessao("operacao", "lideranca"), async (req, res) => {
    try {
        const descarga = await Descarga.findById(req.params.id);

        if (!descarga) {
            return res.status(404).json({
                sucesso: false,
                erro: "Descarga nao encontrada."
            });
        }

        if (descarga.status === "finalizado") {
            return res.status(409).json({
                sucesso: false,
                erro: "Essa descarga ja foi finalizada.",
                dados: descarga
            });
        }

        const fim = new Date();

        descarga.fim = fim;
        descarga.duracaoMin = Math.max(
            0,
            Math.round((fim.getTime() - new Date(descarga.inicio).getTime()) / 60000)
        );
        descarga.status = "finalizado";

        if (req.body.observacao !== undefined) {
            descarga.observacao = req.body.observacao;
        }

        if (req.body.foto !== undefined) {
            descarga.foto = req.body.foto;
        }

        await descarga.save();

        res.json({
            sucesso: true,
            dados: descarga
        });
    } catch (erro) {
        res.status(500).json({
            sucesso: false,
            erro: erro.message
        });
    }
});

// ====================================
// HELPERS
// ====================================
function formatarDataExcel(data) {
    const d = new Date(data);

    return d.toLocaleString("pt-BR", {
        timeZone: "America/Sao_Paulo"
    });
}

function montarFiltroDescarga(query) {
    const filtro = {};

    if (query.status) {
        filtro.status = query.status;
    }

    if (query.placa) {
        filtro.placa = normalizarPlaca(query.placa);
    }

    if (query.industria) {
        const termo = String(query.industria).replace(/[-\/\\^$*+?.()|[\]{}]/g, "\\$&");
        filtro.industriaNome = new RegExp(termo, "i");
    }

    if (query.operador) {
        const termo = String(query.operador).replace(/[-\/\\^$*+?.()|[\]{}]/g, "\\$&");
        filtro.operadorNome = new RegExp(termo, "i");
    }

        if (query.de || query.ate) {
        filtro.inicio = {};

        if (query.de) {
            filtro.inicio.$gte = inicioDoDiaBRT(query.de);
        }

        if (query.ate) {
            filtro.inicio.$lte = new Date(
                inicioDoDiaBRT(query.ate).getTime() + 86400000 - 1
            );
        }
    }

    return filtro;
}

// ====================================
// REPACK — BASES IMPORTÁVEIS E REGISTROS
// ====================================

const ROTULOS_CODIGO = [
    "codigo", "cod", "sku", "code",
    "codigo do produto", "codigo produto"
];

const ROTULOS_NOME = [
    "nome", "produto", "descricao",
    "nome do produto", "descricao do produto", "descricao produto",
    "ajudante", "nome do ajudante"
];

async function importarBase(req, res, Modelo, rotulo) {
    let leitura;

    try {
        leitura = await lerItens(req.body.arquivo, req.body.nomeArquivo);
    } catch (erro) {
        return res.status(400).json({
            sucesso: false,
            erro: "Não foi possível ler o arquivo: " + erro.message
        });
    }

    if (!leitura.itens.length) {
        return res.status(400).json({
            sucesso: false,
            erro: "Nenhum item válido encontrado. A base atual não foi alterada."
        });
    }

    if (leitura.itens.length > 20000) {
        return res.status(400).json({
            sucesso: false,
            erro: "Arquivo com mais de 20.000 linhas. Divida em partes."
        });
    }

    try {
        const agora = new Date();

        const operacoes = leitura.itens.map(function (item) {
            return {
                updateOne: {
                    filter: { codigo: item.codigo },
                    update: {
                        $set: {
                            nome: item.nome,
                            importadoEm: agora
                        }
                    },
                    upsert: true
                }
            };
        });

        const resultado = await Modelo.bulkWrite(operacoes, { ordered: false });

        console.log(
            "📥 Importação de " + rotulo + " por " + req.sessao.nivel +
            ": " + leitura.itens.length + " itens, " +
            (resultado.upsertedCount || 0) + " novos, " +
            (resultado.modifiedCount || 0) + " atualizados"
        );

        res.json({
            sucesso: true,
            linhasLidas: leitura.linhasLidas,
            delimitador: leitura.delimitador,
            recebidos: leitura.itens.length,
            novos: resultado.upsertedCount || 0,
            atualizados: resultado.modifiedCount || 0,
            totalNaBase: await Modelo.countDocuments()
        });
    } catch (erro) {
        console.error("❌ Erro ao importar " + rotulo, erro);

        res.status(500).json({
            sucesso: false,
            erro: "Falha ao gravar a base: " + erro.message
        });
    }
}

// ====================================
// PRODUTOS
// ====================================
app.get("/produtos", exigirSessao("operacao", "lideranca"), async (req, res) => {
    try {
        const filtro = {};

        if (req.query.busca) {
            const termo = String(req.query.busca)
                .replace(/[-\/\\^$*+?.()|[\]{}]/g, "\\$&");

            filtro.$or = [
                { nome: new RegExp(termo, "i") },
                { codigo: new RegExp(termo, "i") }
            ];
        }

        const lista = await Produto
            .find(filtro)
            .select("codigo nome")
            .sort({ nome: 1 });

        res.json(lista);
    } catch (erro) {
        res.status(500).json({ erro: erro.message });
    }
});

app.post("/produtos/importar", exigirSessao("lideranca"), function (req, res) {
    importarBase(req, res, Produto, "produtos");
});

// ====================================
// AJUDANTES
// ====================================
app.get("/ajudantes", exigirSessao("operacao", "lideranca"), async (req, res) => {
    try {
        const filtro = {};

        if (req.query.busca) {
            const termo = String(req.query.busca)
                .replace(/[-\/\\^$*+?.()|[\]{}]/g, "\\$&");

            filtro.$or = [
                { nome: new RegExp(termo, "i") },
                { codigo: new RegExp(termo, "i") }
            ];
        }

        const lista = await Ajudante
            .find(filtro)
            .select("codigo nome")
            .sort({ nome: 1 });

        res.json(lista);
    } catch (erro) {
        res.status(500).json({ erro: erro.message });
    }
});

app.post("/ajudantes/importar", exigirSessao("lideranca"), function (req, res) {
    importarBase(req, res, Ajudante, "ajudantes");
});

// ====================================
// REPACK — FILTROS E HELPERS
// ====================================
const LIMITE_LISTA_REPACK = 2000;

function intervaloBRT(de, ate) {
    const intervalo = {};

    if (de) {
        const inicio = inicioDoDiaBRT(de);

        if (inicio && !isNaN(new Date(inicio).getTime())) {
            intervalo.$gte = inicio;
        }
    }

    if (ate) {
        const fim = inicioDoDiaBRT(ate);

        if (fim && !isNaN(new Date(fim).getTime())) {
            intervalo.$lte = new Date(new Date(fim).getTime() + 86400000 - 1);
        }
    }

    return Object.keys(intervalo).length ? intervalo : null;
}

function escaparRegex(texto) {
    return String(texto).replace(/[-\/\\^$*+?.()|[\]{}]/g, "\\$&");
}

function montarFiltroCaixa(query) {
    const filtro = {};

    const periodo = intervaloBRT(query.de, query.ate);
    if (periodo) filtro.data = periodo;

    if (query.turno) {
        const turno = String(query.turno).toUpperCase();

        if (turno === "A" || turno === "B") filtro.turno = turno;
    }

    if (query.ajudante) {
        filtro.ajudante = new RegExp(escaparRegex(String(query.ajudante).trim()), "i");
    }

    if (query.produto) {
        const termo = escaparRegex(String(query.produto).trim());

        filtro.$or = [
            { produto: new RegExp(termo, "i") },
            { codigo: new RegExp(termo, "i") }
        ];
    }

    return filtro;
}

function montarFiltroDespejo(query) {
    const filtro = {};

    const periodo = intervaloBRT(query.de, query.ate);
    if (periodo) filtro.data = periodo;

    if (query.unidade) {
        const unidade = String(query.unidade).toLowerCase();

        if (unidade === "caixa" || unidade === "unidade") filtro.unidade = unidade;
    }

    if (query.produto) {
        const termo = escaparRegex(String(query.produto).trim());

        filtro.$or = [
            { produto: new RegExp(termo, "i") },
            { codigo: new RegExp(termo, "i") }
        ];
    }

    return filtro;
}

// ====================================
// REPACK — IMPORTAÇÃO DE BASES
// ====================================
async function importarBase(req, res, Modelo, rotulo) {
    let leitura;

    try {
        leitura = await lerItens(req.body.arquivo, req.body.nomeArquivo);
    } catch (erro) {
        return res.status(400).json({
            sucesso: false,
            erro: "Não foi possível ler o arquivo: " + erro.message
        });
    }

    if (!leitura.itens.length) {
        return res.status(400).json({
            sucesso: false,
            erro: "Nenhum item válido encontrado. A base atual não foi alterada."
        });
    }

    if (leitura.itens.length > 20000) {
        return res.status(400).json({
            sucesso: false,
            erro: "Arquivo com mais de 20.000 linhas. Divida em partes."
        });
    }

    try {
        const agora = new Date();

        const operacoes = leitura.itens.map(function (item) {
            return {
                updateOne: {
                    filter: { codigo: item.codigo },
                    update: {
                        $set: {
                            nome: item.nome,
                            importadoEm: agora
                        }
                    },
                    upsert: true
                }
            };
        });

        const resultado = await Modelo.bulkWrite(operacoes, { ordered: false });

        console.log(
            "📥 Importação de " + rotulo + " por " + req.sessao.nivel +
            ": " + leitura.itens.length + " itens, " +
            (resultado.upsertedCount || 0) + " novos, " +
            (resultado.modifiedCount || 0) + " atualizados"
        );

        res.json({
            sucesso: true,
            linhasLidas: leitura.linhasLidas,
            delimitador: leitura.delimitador,
            recebidos: leitura.itens.length,
            novos: resultado.upsertedCount || 0,
            atualizados: resultado.modifiedCount || 0,
            totalNaBase: await Modelo.countDocuments()
        });
    } catch (erro) {
        console.error("❌ Erro ao importar " + rotulo, erro);

        res.status(500).json({
            sucesso: false,
            erro: "Falha ao gravar a base: " + erro.message
        });
    }
}

// ====================================
// PRODUTOS
// ====================================
app.get("/produtos", exigirSessao("operacao", "lideranca"), async (req, res) => {
    try {
        const filtro = {};

        if (req.query.busca) {
            const termo = escaparRegex(String(req.query.busca).trim());

            filtro.$or = [
                { nome: new RegExp(termo, "i") },
                { codigo: new RegExp(termo, "i") }
            ];
        }

        const lista = await Produto
            .find(filtro)
            .select("codigo nome")
            .sort({ nome: 1 });

        res.json(lista);
    } catch (erro) {
        res.status(500).json({ erro: erro.message });
    }
});

app.post("/produtos/importar", exigirSessao("lideranca"), function (req, res) {
    importarBase(req, res, Produto, "produtos");
});

// ====================================
// AJUDANTES
// ====================================
app.get("/ajudantes", exigirSessao("operacao", "lideranca"), async (req, res) => {
    try {
        const filtro = {};

        if (req.query.busca) {
            const termo = escaparRegex(String(req.query.busca).trim());

            filtro.$or = [
                { nome: new RegExp(termo, "i") },
                { codigo: new RegExp(termo, "i") }
            ];
        }

        const lista = await Ajudante
            .find(filtro)
            .select("codigo nome")
            .sort({ nome: 1 });

        res.json(lista);
    } catch (erro) {
        res.status(500).json({ erro: erro.message });
    }
});

app.post("/ajudantes/importar", exigirSessao("lideranca"), function (req, res) {
    importarBase(req, res, Ajudante, "ajudantes");
});

// ====================================
// REPACK — REGISTRO DE CAIXAS
// ====================================
app.post("/repack/caixas", exigirSessao("operacao", "lideranca"), async (req, res) => {
    try {
        const corpo = req.body || {};

        const ajudante = String(corpo.ajudante || "").trim();
        const produto = String(corpo.produto || "").trim();
        const codigo = String(corpo.codigo || "").trim();
        const turno = String(corpo.turno || "").trim().toUpperCase();
        const quantidade = Number(corpo.quantidade);

        const data = corpo.data ? inicioDoDiaBRT(corpo.data) : null;

        if (!data || isNaN(new Date(data).getTime())) {
            return res.status(400).json({
                sucesso: false,
                erro: "Informe a data do repack."
            });
        }

        if (!ajudante) {
            return res.status(400).json({
                sucesso: false,
                erro: "Informe o ajudante."
            });
        }

        if (turno !== "A" && turno !== "B") {
            return res.status(400).json({
                sucesso: false,
                erro: "Turno inválido. Use A ou B."
            });
        }

        if (!produto) {
            return res.status(400).json({
                sucesso: false,
                erro: "Informe o produto."
            });
        }

        if (!isFinite(quantidade) || quantidade <= 0) {
            return res.status(400).json({
                sucesso: false,
                erro: "A quantidade de caixas precisa ser maior que zero."
            });
        }

        const criado = await RepackCaixa.create({
            data: data,
            codigo: codigo,
            produto: produto,
            ajudante: ajudante,
            turno: turno,
            quantidade: quantidade,
            registradoPor: req.sessao.nivel
        });

        res.status(201).json({
            sucesso: true,
            dados: criado
        });
    } catch (erro) {
        res.status(500).json({
            sucesso: false,
            erro: erro.message
        });
    }
});

app.get("/repack/caixas", exigirSessao("operacao", "lideranca"), async (req, res) => {
    try {
        const lista = await RepackCaixa
            .find(montarFiltroCaixa(req.query))
            .sort({ data: -1, criadoEm: -1 })
            .limit(LIMITE_LISTA_REPACK);

        res.json(lista);
    } catch (erro) {
        res.status(500).json({ erro: erro.message });
    }
});

// ====================================
// REPACK — REGISTRO DE DESPEJO
// ====================================
app.post("/repack/despejos", exigirSessao("operacao", "lideranca"), async (req, res) => {
    try {
        const corpo = req.body || {};

        const produto = String(corpo.produto || "").trim();
        const codigo = String(corpo.codigo || "").trim();
        const unidade = String(corpo.unidade || "").trim().toLowerCase();
        const quantidade = Number(corpo.quantidade);

        const data = corpo.data ? inicioDoDiaBRT(corpo.data) : null;

        if (!data || isNaN(new Date(data).getTime())) {
            return res.status(400).json({
                sucesso: false,
                erro: "Informe a data do despejo."
            });
        }

        if (!produto) {
            return res.status(400).json({
                sucesso: false,
                erro: "Informe o produto."
            });
        }

        if (unidade !== "caixa" && unidade !== "unidade") {
            return res.status(400).json({
                sucesso: false,
                erro: "Unidade inválida. Use caixa ou unidade."
            });
        }

        if (!isFinite(quantidade) || quantidade <= 0) {
            return res.status(400).json({
                sucesso: false,
                erro: "A quantidade precisa ser maior que zero."
            });
        }

        const criado = await RepackDespejo.create({
            data: data,
            codigo: codigo,
            produto: produto,
            quantidade: quantidade,
            unidade: unidade,
            registradoPor: req.sessao.nivel
        });

        res.status(201).json({
            sucesso: true,
            dados: criado
        });
    } catch (erro) {
        res.status(500).json({
            sucesso: false,
            erro: erro.message
        });
    }
});

app.get("/repack/despejos", exigirSessao("operacao", "lideranca"), async (req, res) => {
    try {
        const lista = await RepackDespejo
            .find(montarFiltroDespejo(req.query))
            .sort({ data: -1, criadoEm: -1 })
            .limit(LIMITE_LISTA_REPACK);

        res.json(lista);
    } catch (erro) {
        res.status(500).json({ erro: erro.message });
    }
});

// ====================================
// REPACK — PLANILHA E EXPORTAÇÃO
// ====================================
async function montarPlanilhaRepack(lista, tipo) {
    const workbook = new ExcelJS.Workbook();

    const sheet = workbook.addWorksheet(
        tipo === "caixas" ? "Caixas repecadas" : "Produto despejado",
        { views: [{ state: "frozen", ySplit: 1 }] }
    );

    if (tipo === "caixas") {
        sheet.columns = [
            { header: "Data", key: "data", width: 20 },
            { header: "Ajudante", key: "ajudante", width: 26 },
            { header: "Turno", key: "turno", width: 8 },
            { header: "Código", key: "codigo", width: 12 },
            { header: "Produto", key: "produto", width: 55 },
            { header: "Caixas", key: "quantidade", width: 10 }
        ];
    } else {
        sheet.columns = [
            { header: "Data", key: "data", width: 20 },
            { header: "Código", key: "codigo", width: 12 },
            { header: "Produto", key: "produto", width: 55 },
            { header: "Quantidade", key: "quantidade", width: 12 },
            { header: "Unidade", key: "unidade", width: 10 }
        ];
    }

    const cabecalho = sheet.getRow(1);

    cabecalho.font = { bold: true, color: { argb: "FFFFFFFF" } };
    cabecalho.fill = {
        type: "pattern",
        pattern: "solid",
        fgColor: { argb: "FF1A1A1A" }
    };

    lista.forEach(function (item) {
        if (tipo === "caixas") {
            sheet.addRow({
                data: item.data ? formatarDataExcel(item.data) : "",
                ajudante: item.ajudante || "",
                turno: item.turno || "",
                codigo: item.codigo || "",
                produto: item.produto || "",
                quantidade: Number(item.quantidade || 0)
            });
        } else {
            sheet.addRow({
                data: item.data ? formatarDataExcel(item.data) : "",
                codigo: item.codigo || "",
                produto: item.produto || "",
                quantidade: Number(item.quantidade || 0),
                unidade: item.unidade || ""
            });
        }
    });

    sheet.addRow({});

    if (tipo === "caixas") {
        const total = lista.reduce(function (soma, item) {
            return soma + Number(item.quantidade || 0);
        }, 0);

        const linha = sheet.addRow({
            produto: "TOTAL DE CAIXAS",
            quantidade: total
        });

        linha.font = { bold: true };
    } else {
        const emCaixas = lista
            .filter(function (item) { return item.unidade === "caixa"; })
            .reduce(function (soma, item) {
                return soma + Number(item.quantidade || 0);
            }, 0);

        const emUnidades = lista
            .filter(function (item) { return item.unidade === "unidade"; })
            .reduce(function (soma, item) {
                return soma + Number(item.quantidade || 0);
            }, 0);

        const linhaCaixas = sheet.addRow({
            produto: "TOTAL EM CAIXAS",
            quantidade: emCaixas
        });

        const linhaUnidades = sheet.addRow({
            produto: "TOTAL EM UNIDADES",
            quantidade: emUnidades
        });

        linhaCaixas.font = { bold: true };
        linhaUnidades.font = { bold: true };
    }

    return workbook.xlsx.writeBuffer();
}

function enviarPlanilhaRepack(res, buffer, nome) {
    res.setHeader(
        "Content-Type",
        "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
    );

    res.setHeader("Content-Disposition", 'attachment; filename="' + nome + '"');
    res.send(Buffer.from(buffer));
}

app.get("/repack/caixas/export", exigirSessao("lideranca"), async (req, res) => {
    try {
        const lista = await RepackCaixa
            .find(montarFiltroCaixa(req.query))
            .sort({ data: -1, criadoEm: -1 });

        const buffer = await montarPlanilhaRepack(lista, "caixas");
        const hoje = new Date().toISOString().slice(0, 10);

        enviarPlanilhaRepack(res, buffer, "repack-caixas-" + hoje + ".xlsx");
    } catch (erro) {
        res.status(500).json({ erro: erro.message });
    }
});

app.get("/repack/despejos/export", exigirSessao("lideranca"), async (req, res) => {
    try {
        const lista = await RepackDespejo
            .find(montarFiltroDespejo(req.query))
            .sort({ data: -1, criadoEm: -1 });

        const buffer = await montarPlanilhaRepack(lista, "despejos");
        const hoje = new Date().toISOString().slice(0, 10);

        enviarPlanilhaRepack(res, buffer, "repack-despejos-" + hoje + ".xlsx");
    } catch (erro) {
        res.status(500).json({ erro: erro.message });
    }
});

// ====================================
// LOGIN
// ====================================
const tentativas = new Map();
const MAX_TENTATIVAS = 8;
const JANELA_MS = 15 * 60 * 1000;

function estaBloqueado(chave) {
    const registro = tentativas.get(chave);

    if (!registro) return false;

    if (Date.now() - registro.desde > JANELA_MS) {
        tentativas.delete(chave);
        return false;
    }

    return registro.total >= MAX_TENTATIVAS;
}

function registrarFalha(chave) {
    const registro = tentativas.get(chave);

    if (!registro || Date.now() - registro.desde > JANELA_MS) {
        tentativas.set(chave, { total: 1, desde: Date.now() });
        return;
    }

    registro.total++;
}

app.post("/login", function (req, res) {
    const chave = req.ip || "sem-ip";

    if (estaBloqueado(chave)) {
        return res.status(429).json({
            sucesso: false,
            erro: "Muitas tentativas. Aguarde 15 minutos."
        });
    }

    const nivel = req.body && req.body.nivel;
    const senha = req.body && req.body.senha;

    if (nivel !== "operacao" && nivel !== "lideranca") {
        return res.status(400).json({
            sucesso: false,
            erro: "Nivel invalido."
        });
    }

    const esperada = nivel === "lideranca"
        ? process.env.SENHA_LIDERANCA
        : process.env.SENHA_OPERACAO;

    if (!esperada) {
        return res.status(500).json({
            sucesso: false,
            erro: "Senha nao configurada no servidor."
        });
    }

    if (!senha || !iguaisSeguro(senha, esperada)) {
        registrarFalha(chave);

        return res.status(401).json({
            sucesso: false,
            erro: "Senha incorreta."
        });
    }

    tentativas.delete(chave);

    const seguro = req.secure || req.headers["x-forwarded-proto"] === "https";

    res.cookie("sessao", criarSessao(nivel), {
        httpOnly: true,
        sameSite: "lax",
        secure: seguro,
        path: "/",
        maxAge: SESSAO_HORAS * 3600 * 1000
    });

    res.json({ sucesso: true, nivel: nivel });
});

app.post("/logout", function (req, res) {
    res.clearCookie("sessao", { path: "/" });
    res.json({ sucesso: true });
});

app.get("/sessao", function (req, res) {
    const sessao = lerSessao(lerCookies(req).sessao);

    if (!sessao) {
        return res.status(401).json({ sucesso: false, erro: "Sem sessao." });
    }

    res.json({ sucesso: true, nivel: sessao.nivel });
});

// ====================================
// ENCERRAMENTO AUTOMATICO POR INATIVIDADE
// ====================================
const HORAS_INATIVIDADE = Number(process.env.HORAS_INATIVIDADE || 6);
const INTERVALO_VARREDURA_MS = 10 * 60 * 1000;

async function encerrarViagensInativas() {
    const limite = new Date(Date.now() - HORAS_INATIVIDADE * 3600 * 1000);

    try {
        const resultado = await Movimento.updateMany(
            {
                statusEtapa: { $lt: 10 },
                $or: [
                    { atualizadoEm: { $lt: limite } },
                    {
                        atualizadoEm: { $exists: false },
                        criadoEm: { $lt: limite }
                    }
                ]
            },
            {
                $set: {
                    statusEtapa: 10,
                    fechadaAutomaticamente: true,
                    encerradaEm: new Date()
                }
            }
        );

        if (resultado.modifiedCount) {
            console.log(
                "⏱️ " + resultado.modifiedCount +
                " viagem(ns) encerrada(s) por inatividade de " +
                HORAS_INATIVIDADE + "h"
            );
        }
    } catch (erro) {
        console.error("Falha na varredura de inatividade:", erro.message);
    }
}

app.listen(process.env.PORT, "0.0.0.0", () => {
    console.log(`🚀 Servidor rodando na porta ${process.env.PORT}`);
    encerrarViagensInativas();
    setInterval(encerrarViagensInativas, INTERVALO_VARREDURA_MS);
});

app.listen(process.env.PORT, "0.0.0.0", () => {
    console.log(`🚀 Servidor rodando na porta ${process.env.PORT}`);
});
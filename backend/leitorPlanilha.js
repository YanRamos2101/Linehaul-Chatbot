// Leitor tolerante de CSV e XLSX para as bases do Repack.
// Devolve sempre [{ codigo, nome }].
// Aceita arquivo sujo: separador variavel, aspas soltas, BOM, CRLF.

const ExcelJS = require("exceljs");

const ROTULOS_CODIGO = [
    "codigo", "cod", "sku", "code", "codigo do produto", "codigo produto",
    "codigo ajudante", "matricula"
];

const ROTULOS_NOME = [
    "nome", "produto", "descricao", "nome do produto", "descricao do produto",
    "descricao produto", "ajudante", "nome do ajudante", "nome ajudante"
];

const CANDIDATOS_DELIMITADOR = [";", ",", "\t", "|"];

// ====================================
// NORMALIZACAO
// ====================================
function normalizarRotulo(valor) {
    return String(valor || "")
        .normalize("NFD")
        .replace(/[\u0300-\u036f]/g, "")
        .replace(/[^A-Za-z0-9 ]/g, " ")
        .replace(/\s+/g, " ")
        .trim()
        .toLowerCase();
}

function normalizarCodigo(valor) {
    return String(valor || "")
        .normalize("NFD")
        .replace(/[\u0300-\u036f]/g, "")
        .replace(/\s+/g, " ")
        .trim()
        .toUpperCase();
}

function removerBOM(texto) {
    return texto.charCodeAt(0) === 0xfeff ? texto.slice(1) : texto;
}

function valorCelula(celula) {
    if (celula === null || celula === undefined) return "";

    if (typeof celula === "object") {
        if (celula.richText && Array.isArray(celula.richText)) {
            return celula.richText.map(function (parte) {
                return parte.text || "";
            }).join("").trim();
        }

        if (celula.text !== undefined && celula.text !== null) {
            return String(celula.text).trim();
        }

        if (celula.result !== undefined && celula.result !== null) {
            return String(celula.result).trim();
        }
    }

    return String(celula).trim();
}

// ====================================
// PARSER CSV TOLERANTE
// Aspas so abrem campo no inicio dele.
// Aspa solta no meio do texto e tratada como caractere comum.
// ====================================
function lerCSV(texto, delimitador) {
    const linhas = [];
    let linha = [];
    let campo = "";
    let dentro = false;
    let i = 0;

    function fecharCampo() {
        linha.push(campo);
        campo = "";
    }

    function fecharLinha() {
        fecharCampo();

        const temAlgo = linha.some(function (valor) {
            return String(valor).trim() !== "";
        });

        if (temAlgo) linhas.push(linha);

        linha = [];
    }

    while (i < texto.length) {
        const caractere = texto[i];

        if (dentro) {
            if (caractere === '"') {
                if (texto[i + 1] === '"') {
                    campo += '"';
                    i += 2;
                    continue;
                }

                dentro = false;
                i++;
                continue;
            }

            campo += caractere;
            i++;
            continue;
        }

        // Aspas apenas abrem campo se ele ainda estiver vazio
        if (caractere === '"' && campo.trim() === "") {
            dentro = true;
            campo = "";
            i++;
            continue;
        }

        if (caractere === delimitador) {
            fecharCampo();
            i++;
            continue;
        }

        if (caractere === "\r") {
            i++;
            continue;
        }

        if (caractere === "\n") {
            fecharLinha();
            i++;
            continue;
        }

        campo += caractere;
        i++;
    }

    if (campo.length || linha.length) fecharLinha();

    return linhas;
}

// ====================================
// DETECCAO DO DELIMITADOR
// Testa cada candidato e pontua:
// cabecalho reconhecivel vale mais que consistencia.
// ====================================
function pontuarDelimitador(texto, delimitador) {
    const linhas = lerCSV(texto, delimitador);

    if (!linhas.length) {
        return { pontos: -1, linhas: [] };
    }

    const largura = linhas[0].length;
    const rotulos = linhas[0].map(normalizarRotulo);

    const temRotulo = rotulos.some(function (valor) {
        return ROTULOS_CODIGO.indexOf(valor) !== -1 ||
               ROTULOS_NOME.indexOf(valor) !== -1;
    });

    const contagem = {};

    linhas.forEach(function (l) {
        contagem[l.length] = (contagem[l.length] || 0) + 1;
    });

    const modal = Object.keys(contagem).sort(function (a, b) {
        return contagem[b] - contagem[a];
    })[0];

    const consistencia = contagem[modal] / linhas.length;

    let pontos = largura > 1 ? 1 : 0;

    if (temRotulo) pontos += 5;

    pontos += consistencia * 2;

    if (Number(modal) > 1) pontos += 1;

    return { pontos: pontos, linhas: linhas };
}

function lerTexto(texto) {
    let melhor = { pontos: -1, linhas: [], delimitador: ";" };

    CANDIDATOS_DELIMITADOR.forEach(function (delimitador) {
        const avaliado = pontuarDelimitador(texto, delimitador);

        if (avaliado.pontos > melhor.pontos) {
            melhor = {
                pontos: avaliado.pontos,
                linhas: avaliado.linhas,
                delimitador: delimitador
            };
        }
    });

    return melhor;
}

// ====================================
// XLSX
// ====================================
async function lerXLSX(buffer) {
    const workbook = new ExcelJS.Workbook();

    await workbook.xlsx.load(buffer);

    let sheet = null;

    for (const aba of workbook.worksheets) {
        if (aba.rowCount > 0) {
            sheet = aba;
            break;
        }
    }

    if (!sheet) {
        throw new Error("Nenhuma aba com dados encontrada no arquivo.");
    }

    const largura = Math.max(sheet.columnCount, 1);
    const linhas = [];

    sheet.eachRow(function (row) {
        const valores = [];

        for (let coluna = 1; coluna <= largura; coluna++) {
            valores.push(valorCelula(row.getCell(coluna).value));
        }

        linhas.push(valores);
    });

    return { linhas: linhas, delimitador: null };
}

// ====================================
// EXTRACAO DOS ITENS
// Celulas depois do nome sao continuacao dele
// (caso de nome com virgula em arquivo separado por virgula).
// ====================================
function montarNome(linha, idxNome, idxCodigo, delimitador) {
    const partes = [];

    for (let i = idxNome; i < linha.length; i++) {
        if (i === idxCodigo) continue;

        partes.push(String(linha[i] || ""));
    }

    const juncao = delimitador ? delimitador : " ";

    return partes.join(juncao).replace(/\s+/g, " ").trim();
}

function extrairItens(linhas, delimitador) {
    if (!linhas.length) return [];

    const primeira = linhas[0].map(normalizarRotulo);

    const colCodigo = primeira.findIndex(function (valor) {
        return ROTULOS_CODIGO.indexOf(valor) !== -1;
    });

    const colNome = primeira.findIndex(function (valor) {
        return ROTULOS_NOME.indexOf(valor) !== -1;
    });

    const temCabecalho = colCodigo !== -1 || colNome !== -1;

    let idxCodigo;
    let idxNome;
    let inicio;

    if (temCabecalho) {
        inicio = 1;
        idxCodigo = colCodigo;
        idxNome = colNome !== -1 ? colNome : colCodigo;
    } else {
        const largura = linhas[0].length;

        inicio = 0;
        idxCodigo = largura >= 2 ? 0 : -1;
        idxNome = largura >= 2 ? 1 : 0;
    }

    const mapa = new Map();

    for (let i = inicio; i < linhas.length; i++) {
        const linha = linhas[i] || [];

        const nome = normalizarEspacos(
            montarNome(linha, idxNome, idxCodigo, delimitador)
        );

        if (!nome) continue;

        const codigoBruto = idxCodigo >= 0
            ? String(linha[idxCodigo] || "").trim()
            : "";

        // Sem codigo no arquivo: o nome vira a chave
        const codigo = normalizarCodigo(codigoBruto) || normalizarCodigo(nome);

        if (!codigo) continue;

        // Codigo repetido no arquivo: vale a ultima linha
        mapa.set(codigo, { codigo: codigo, nome: nome });
    }

    return Array.from(mapa.values());
}

function normalizarEspacos(texto) {
    return String(texto || "").replace(/\s+/g, " ").trim();
}

// ====================================
// API DO MODULO
// ====================================
async function lerItens(base64, nomeArquivo) {
    const buffer = Buffer.from(String(base64 || ""), "base64");

    if (!buffer.length) {
        throw new Error("Arquivo vazio ou ilegível.");
    }

    const nome = String(nomeArquivo || "").toLowerCase();

    let resultado;

    if (nome.endsWith(".csv") || nome.endsWith(".txt")) {
        const texto = removerBOM(buffer.toString("utf8"));
        resultado = lerTexto(texto);
    } else if (nome.endsWith(".xlsx") || nome.endsWith(".xlsm")) {
        resultado = await lerXLSX(buffer);
    } else {
        throw new Error("Formato não aceito. Envie .csv ou .xlsx.");
    }

    return {
        itens: extrairItens(resultado.linhas, resultado.delimitador),
        linhasLidas: resultado.linhas.length,
        delimitador: resultado.delimitador
    };
}

module.exports = { lerItens: lerItens };
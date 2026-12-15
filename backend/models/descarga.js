const mongoose = require("mongoose");

const STATUS = ["em_andamento", "finalizado"];

// Placa normalizada: sem espaco, sem hifen, maiuscula
function normalizarPlaca(placa) {
    return String(placa || "")
        .toUpperCase()
        .replace(/[^A-Z0-9]/g, "");
}

// Aceita Mercosul (ABC1D23) e o padrao antigo (ABC1234)
function placaValida(placa) {
    return (
        /^[A-Z]{3}[0-9][A-Z][0-9]{2}$/.test(placa) ||
        /^[A-Z]{3}[0-9]{4}$/.test(placa)
    );
}

const descargaSchema = new mongoose.Schema(
    {
        operador: {
            type: mongoose.Schema.Types.ObjectId,
            ref: "Operador",
            default: null
        },
        operadorNome: {
            type: String,
            required: true,
            trim: true
        },
        placa: {
            type: String,
            required: true,
            uppercase: true,
            trim: true
        },
        industria: {
            type: mongoose.Schema.Types.ObjectId,
            ref: "Industria",
            default: null
        },
        industriaNome: {
            type: String,
            required: true,
            trim: true
        },
        inicio: {
            type: Date,
            required: true,
            default: Date.now
        },
        fim: {
            type: Date,
            default: null
        },
        duracaoMin: {
            type: Number,
            default: null
        },
        status: {
            type: String,
            enum: STATUS,
            default: "em_andamento",
            index: true
        },
        observacao: {
            type: String,
            default: null
        },
        // Foto em Base64, redimensionada no frontend, igual ao campo do movimento
        foto: {
            type: String,
            default: null
        }
    },
    {
        timestamps: true
    }
);

// Regra de negocio no banco: no maximo uma descarga aberta por placa.
// O filtro parcial faz o indice valer apenas para status em_andamento,
// permitindo varias descargas finalizadas para a mesma placa.
descargaSchema.index(
    { placa: 1 },
    {
        unique: true,
        partialFilterExpression: { status: "em_andamento" },
        name: "placa_aberta_unica"
    }
);

descargaSchema.pre("validate", function () {
    if (this.placa) {
        this.placa = normalizarPlaca(this.placa);
    }
});

module.exports = mongoose.model("Descarga", descargaSchema);
module.exports.normalizarPlaca = normalizarPlaca;
module.exports.placaValida = placaValida;
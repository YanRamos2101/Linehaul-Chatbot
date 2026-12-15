const mongoose = require("mongoose");

// Normaliza o nome para comparacao: sem acento, sem espaco sobrando, maiusculo
function normalizar(texto) {
    return String(texto)
        .normalize("NFD")
        .replace(/[\u0300-\u036f]/g, "")
        .replace(/\s+/g, " ")
        .trim()
        .toUpperCase();
}

const operadorSchema = new mongoose.Schema(
    {
        nome: {
            type: String,
            required: true,
            trim: true
        },
        nomeNormalizado: {
            type: String,
            unique: true,
            index: true
        },
        matricula: {
            type: String,
            default: null,
            trim: true
        },
        turno: {
            type: String,
            default: null,
            enum: ["A", "B", null]
        },
        ativo: {
            type: Boolean,
            default: true
        },
        criadoEm: {
            type: Date,
            default: Date.now
        }
    },
    {
        timestamps: true
    }
);

operadorSchema.pre("validate", function () {
    if (this.nome) {
        this.nomeNormalizado = normalizar(this.nome);
    }
});

operadorSchema.pre("findOneAndUpdate", function () {
    const novoNome = this.getUpdate().nome || (this.getUpdate().$set && this.getUpdate().$set.nome);

    if (novoNome) {
        const normalizado = normalizar(novoNome);

        if (this.getUpdate().$set) {
            this.getUpdate().$set.nomeNormalizado = normalizado;
        } else {
            this.getUpdate().nomeNormalizado = normalizado;
        }
    }
});

module.exports = mongoose.model("Operador", operadorSchema);
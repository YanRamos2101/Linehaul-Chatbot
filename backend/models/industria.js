const mongoose = require("mongoose");

function normalizar(texto) {
    return String(texto)
        .normalize("NFD")
        .replace(/[\u0300-\u036f]/g, "")
        .replace(/\s+/g, " ")
        .trim()
        .toUpperCase();
}

const industriaSchema = new mongoose.Schema(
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
        sigla: {
            type: String,
            default: null,
            trim: true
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

industriaSchema.pre("validate", function () {
    if (this.nome) {
        this.nomeNormalizado = normalizar(this.nome);
    }
});

industriaSchema.pre("findOneAndUpdate", function () {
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

module.exports = mongoose.model("Industria", industriaSchema);
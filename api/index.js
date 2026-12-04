const express = require("express");
const fs = require("fs");
const path = require("path");
const cors = require("cors");

const app = express();
const MAX_DOCUMENTO_BYTES = 5 * 1024 * 1024;

app.use(express.json({ limit: "8mb" }));
app.use(cors());

app.use(express.static(path.join(__dirname, "../frontend")));

const DEFAULT_DB_FILE = path.join(__dirname, "../backend/db.json");
const DB_FILE = process.env.DB_FILE || DEFAULT_DB_FILE;

function readDB() {
  if (!fs.existsSync(DB_FILE)) {
    const seedDb = fs.existsSync(DEFAULT_DB_FILE)
      ? JSON.parse(fs.readFileSync(DEFAULT_DB_FILE, "utf8"))
      : { usuarios: [], pacientes: [], triagens: [], consultas: [], estoque: [], historicoEntradas: [] };

    const directory = path.dirname(DB_FILE);
    if (!fs.existsSync(directory)) {
      fs.mkdirSync(directory, { recursive: true });
    }
    fs.writeFileSync(DB_FILE, JSON.stringify(seedDb, null, 2), "utf8");
    return seedDb;
  }

  const db = JSON.parse(fs.readFileSync(DB_FILE, "utf8"));
  db.usuarios = Array.isArray(db.usuarios) ? db.usuarios : [];
  db.pacientes = Array.isArray(db.pacientes) ? db.pacientes : [];
  db.triagens = Array.isArray(db.triagens) ? db.triagens : [];
  db.consultas = Array.isArray(db.consultas) ? db.consultas : [];
  db.estoque = Array.isArray(db.estoque) ? db.estoque : [];
  db.historicoEntradas = Array.isArray(db.historicoEntradas) ? db.historicoEntradas : [];
  return db;
}

function writeDB(data) {
  fs.writeFileSync(DB_FILE, JSON.stringify(data, null, 2));
}

// LOGIN
app.post("/login", (req, res) => {
  const db = readDB();

  const user = db.usuarios.find(u =>
    u.usuario === req.body.usuario &&
    u.senha === req.body.senha
  );

  if (!user) {
    return res.status(401).json({
      erro: "Login inválido"
    });
  }

  res.json(user);
});

// ATENDIMENTO
app.post("/atendimento", (req, res) => {
  const db = readDB();
  const nome = String(req.body.nome || "").trim();

  if (!nome) {
    return res.status(400).json({ erro: "Informe o nome do paciente." });
  }

  let documento;
  if (req.body.documento) {
    const nomeArquivo = String(req.body.documento.nome || "").trim();
    const conteudo = String(req.body.documento.conteudo || "");
    const arquivoCodificado = /^data:([^;,]+);base64,([A-Za-z0-9+/]*={0,2})$/.exec(conteudo);

    if (!nomeArquivo || !arquivoCodificado) {
      return res.status(400).json({ erro: "Documento ou foto inválido." });
    }

    if (Buffer.from(arquivoCodificado[2], "base64").length > MAX_DOCUMENTO_BYTES) {
      return res.status(413).json({ erro: "O arquivo deve ter no máximo 5 MB." });
    }

    documento = {
      nome: nomeArquivo,
      tipo: arquivoCodificado[1],
      conteudo
    };
  }

  const paciente = {
    id: Date.now(),
    nome,
    cpf: String(req.body.cpf || "").trim(),
    tipo: String(req.body.tipo || "").trim(),
    status: "triagem",
    createdAt: new Date().toISOString()
  };

  if (documento) {
    paciente.documento = documento;
  }

  db.pacientes.push(paciente);
  writeDB(db);

  res.status(201).json(paciente);
});

app.get("/pacientes", (req, res) => {
  res.json(readDB().pacientes);
});

// TRIAGEM
app.post("/triagem", (req, res) => {
  const db = readDB();
  const nome = String(req.body.nome || "").trim();
  const temperatura = req.body.temperatura ?? req.body.temp ?? "";
  let risco = req.body.risco || req.body.resultado;

  if (!nome) {
    return res.status(400).json({ erro: "Informe o nome do paciente." });
  }

  if (Number(temperatura) >= 39) {
    risco = "vermelho";
  } else if (Number(temperatura) >= 38) {
    risco = "amarelo";
  } else if (!risco) {
    risco = "verde";
  }

  const triagem = {
    id: Date.now(),
    pacienteId: req.body.pacienteId || null,
    nome,
    sintomas: req.body.sintomas || req.body.sintoma || "",
    temperatura,
    alergia: req.body.alergia,
    observacao: req.body.observacao,
    risco,
    status: "aguardando_medico",
    createdAt: new Date().toISOString()
  };

  db.triagens.push(triagem);

  if (triagem.pacienteId) {
    const paciente = db.pacientes.find(
      p => String(p.id) === String(triagem.pacienteId)
    );
    if (paciente) {
      paciente.status = "aguardando_medico";
    }
  }

  writeDB(db);

  res.status(201).json({
    mensagem: "Triagem registrada com sucesso.",
    triagem
  });
});

// LISTAR TRIAGENS
app.get("/triagens", (req, res) => {
  const db = readDB();
  res.json(db.triagens);
});

// CHAMAR PACIENTE NA TV
app.post("/tv/chamar", (req, res) => {
  const paciente = String(req.body.paciente || "").trim();

  if (!paciente) {
    return res.status(400).json({ erro: "Informe o nome do paciente." });
  }

  const db = readDB();
  if (!db.tv || typeof db.tv !== "object") {
    db.tv = { chamada: null, historico: [] };
  }
  if (!Array.isArray(db.tv.historico)) {
    db.tv.historico = [];
  }

  const chamada = {
    id: Date.now(),
    paciente,
    localTipo: String(req.body.localTipo || "CONSULTÓRIO").trim(),
    localNumero: String(req.body.localNumero || "01").trim(),
    data: new Date().toISOString()
  };

  db.tv.chamada = chamada;
  db.tv.historico.unshift(chamada);
  db.tv.historico = db.tv.historico.slice(0, 20);
  writeDB(db);

  res.status(201).json({
    sucesso: true,
    mensagem: "Paciente chamado na TV com sucesso!",
    chamada
  });
});

app.get("/tv/chamada", (req, res) => {
  const tv = readDB().tv || {};
  res.json({
    chamada: tv.chamada || null,
    historico: Array.isArray(tv.historico) ? tv.historico : []
  });
});

// IMPLEMENTADO: rota com lista fixa de medicações
app.get("/lista-medicacoes", (req, res) => {
  res.json([
    "Dipirona",
    "Paracetamol",
    "Ibuprofeno",
    "Amoxicilina",
    "Azitromicina",
    "Loratadina",
    "Omeprazol",
    "Buscopan",
    "Dramin",
    "Soro fisiológico"
  ]);
});

// ESTOQUE
app.get("/estoque", (req, res) => {
  res.json(readDB().estoque);
});

app.post("/estoque", (req, res) => {
  const nome = String(req.body.nome || "").trim();
  const quantidade = Number(req.body.quantidade);
  const unidade = String(req.body.unidade || "").trim();
  const categoria = String(req.body.categoria || "").trim();

  if (!nome || !Number.isFinite(quantidade) || quantidade < 1) {
  return res.status(400).json({ erro: "Informe nome e quantidade válidos." });
  }

  const db = readDB();
  let medicamento = db.estoque.find(m => m.nome.toLowerCase() === nome.toLowerCase());

  if (medicamento) {
  medicamento.quantidade += quantidade;
  } else {
  medicamento = { id: Date.now(), nome, quantidade, unidade, categoria };
  db.estoque.push(medicamento);
  }

  db.historicoEntradas.unshift({
  id: Date.now(),
  medicamentoId: medicamento.id,
  nome,
  quantidade,
  observacao: "",
  criadoEm: new Date().toISOString()
  });

  writeDB(db);
  res.status(201).json(medicamento);
});

app.patch("/estoque/:id", (req, res) => {
  const db = readDB();
  const medicamento = db.estoque.find(m => String(m.id) === String(req.params.id));
  const quantidade = Number(req.body.quantidade);

  if (!medicamento) return res.status(404).json({ erro: "Medicamento não encontrado." });
  if (!Number.isFinite(quantidade)) return res.status(400).json({ erro: "Quantidade inválida." });

  medicamento.quantidade = Math.max(0, medicamento.quantidade + quantidade);
  db.historicoEntradas.unshift({
  id: Date.now(),
  medicamentoId: medicamento.id,
  nome: medicamento.nome,
  quantidade,
  observacao: String(req.body.observacao || "").trim(),
  criadoEm: new Date().toISOString()
  });
  writeDB(db);
  res.json(medicamento);
});

app.delete("/estoque/:id", (req, res) => {
  const db = readDB();
  const indice = db.estoque.findIndex(m => String(m.id) === String(req.params.id));
  if (indice === -1) return res.status(404).json({ erro: "Medicamento não encontrado." });
  db.estoque.splice(indice, 1);
  writeDB(db);
  res.json({ mensagem: "Medicamento removido." });
});

// CONSULTA
app.post("/consulta", (req, res) => {
  const db = readDB();

  const consulta = {
    id: Date.now(),
    paciente: req.body.paciente,
    diagnostico: req.body.diagnostico,
    medicacao: req.body.medicacao,
    obs: req.body.obs,
    createdAt: new Date()
  };

  db.consultas.push(consulta);
  writeDB(db);

  res.json(consulta);
});

// MEDICAÇÕES
app.get("/medicacoes", (req, res) => {
  const db = readDB();
  res.json(db.consultas || []);
});

// LISTA DE MEDICAÇÕES
app.get("/lista-medicacoes", (req, res) => {
    res.json([
        "Dipirona",
        "Paracetamol",
        "Ibuprofeno",
        "Amoxicilina",
        "Azitromicina",
        "Loratadina",
        "Omeprazol",
        "Buscopan",
        "Dramin",
        "Soro fisiológico"
    ]);
});



// START DO SERVIDOR
const PORT = process.env.PORT || 3000;

app.listen(PORT, "0.0.0.0", () => {
    console.log(`Servidor rodando na porta ${PORT}`);
});

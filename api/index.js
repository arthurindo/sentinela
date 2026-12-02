const express = require("express");
const fs = require("fs");
const path = require("path");
const cors = require("cors");

const app = express();

app.use(express.json());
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

  const paciente = {
    id: Date.now(),
    nome: req.body.nome,
    cpf: req.body.cpf,
    tipo: req.body.tipo,
    status: "triagem",
    createdAt: new Date()
  };

  db.pacientes.push(paciente);
  writeDB(db);

  res.json(paciente);
});

// TRIAGEM
app.post("/triagem", (req, res) => {
  const db = readDB();

  let risco = req.body.risco;

  if (req.body.temperatura >= 39) {
    risco = "vermelho";
  } else if (req.body.temperatura >= 38) {
    risco = "amarelo";
  } else if (!risco) {
    risco = "verde";
  }

  const triagem = {
    id: Date.now(),
    nome: req.body.nome,
    sintoma: req.body.sintoma,
    temperatura: req.body.temperatura,
    alergia: req.body.alergia,
    observacao: req.body.observacao,
    risco,
    status: "aguardando_medico",
    createdAt: new Date()
  };

  db.triagens.push(triagem);
  writeDB(db);

  res.json(triagem);
});

// LISTAR TRIAGENS
app.get("/triagens", (req, res) => {
  const db = readDB();
  res.json(db.triagens);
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

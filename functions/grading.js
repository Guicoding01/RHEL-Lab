function normalizeCommand(command) {
  return String(command || "").trim().replace(/\s+/g, " ");
}

function matchesAny(patterns, command, flags = "") {
  return patterns.some(pattern => new RegExp(pattern, flags).test(command));
}

function evaluateAnswer(question, command) {
  const raw = normalizeCommand(command);
  const expected = normalizeCommand(question.expectedCommand);
  if (!raw) {
    return {
      status: "skipped",
      score: 0,
      feedback: question.explanation,
      method: "Questão pulada"
    };
  }
  if (raw === expected || matchesAny(question.acceptedPatterns, raw)) {
    return {
      status: "correct",
      score: 1,
      feedback: question.explanation,
      method: "Validação de sintaxe pelo servidor"
    };
  }
  if (matchesAny(question.partialPatterns, raw)) {
    const hint = question.partialHint || "Quase lá! Verifique se faltou alguma flag obrigatória.";
    return {
      status: "partial",
      score: 0.5,
      feedback: `${hint} ${question.explanation}`,
      method: "Validação parcial pelo servidor"
    };
  }
  if (raw.toLowerCase() === expected.toLowerCase() || matchesAny(question.acceptedPatterns, raw, "i")) {
    return {
      status: "partial",
      score: 0.5,
      feedback: `Atenção às letras maiúsculas e minúsculas (o Linux é case-sensitive nas flags e nomes). ${question.explanation}`,
      method: "Validação parcial — case-sensitivity"
    };
  }

  const missingFlagChecks = [
    { pattern: /^setsebool\s+httpd_can_network_connect\s+(on|1|true)$/i, hint: "Faltou a flag '-P' para tornar o booleano SELinux permanente." },
    { pattern: /^firewall-cmd\s+--add-service=https$/i, hint: "Faltou a flag '--permanent' para persistir a regra no firewalld." },
    { pattern: /^firewall-cmd\s+--add-port=8443\/tcp$/i, hint: "Faltou a flag '--permanent' para persistir a regra no firewalld." },
    { pattern: /^lvextend\s+-L\s+\+2G\s+\/dev\/vg_dados\/lv_app$/i, hint: "Faltou a flag '-r' (--resizefs) para redimensionar automaticamente o filesystem." },
    { pattern: /^rsync\s+-[a-z]*a[a-z]*\s+\/srv\/dados\/?\s+\/backup\/dados\/?$/i, hint: "Faltaram as flags '-A' (ACLs) e '-X' (xattrs/SELinux) no rsync." }
  ];
  const missingFlag = missingFlagChecks.find(check => check.pattern.test(raw));
  if (missingFlag) {
    return {
      status: "partial",
      score: 0.5,
      feedback: `${missingFlag.hint} ${question.explanation}`,
      method: "Validação parcial pelo servidor"
    };
  }
  return {
    status: "incorrect",
    score: 0,
    feedback: question.explanation,
    method: "Validação pelo servidor"
  };
}

module.exports = { evaluateAnswer, normalizeCommand };

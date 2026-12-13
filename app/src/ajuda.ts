// Perguntas frequentes do Cálculo em Dia Empresas.
// Conteúdo único: alimenta a página /ajuda e pode servir de base controlada para o atendimento por WhatsApp.
// Regra: só afirmar o que o app faz hoje. Ao mudar preço, plano ou regra, atualize aqui também.

export interface Pergunta {
  id: string;
  p: string;
  /** Resposta em parágrafos curtos. */
  r: string[];
}
export interface Tema {
  id: string;
  titulo: string;
  perguntas: Pergunta[];
}

export const AJUDA: Tema[] = [
  {
    id: "comecar",
    titulo: "Primeiros passos",
    perguntas: [
      {
        id: "o-que-e",
        p: "O que o Cálculo em Dia Empresas faz?",
        r: [
          "Guarda os funcionários da sua empresa e calcula a folha do mês, holerites, férias, 13º, rescisões, encargos, FGTS e guias com vencimento. Também monta escalas, imprime a folha de ponto preenchida e mostra o impacto do fim da escala 6x1 na sua equipe.",
          "Ele não envia nada ao eSocial nem à Receita: os cálculos e documentos ficam prontos para você ou o seu contador usarem.",
        ],
      },
      {
        id: "entrar",
        p: "Como eu entro? Tem senha?",
        r: [
          "Não tem senha. Digite o seu e-mail e enviaremos um link de acesso. O link vale por 15 minutos e só pode ser usado uma vez.",
          "Se o e-mail não chegar em alguns minutos, confira a caixa de spam ou de promoções.",
        ],
      },
      {
        id: "por-onde-comecar",
        p: "Por onde eu começo?",
        r: [
          "São três passos: confira os dados da empresa (regime de tributação e se há acordo de 42 horas), cadastre os funcionários e abra a folha do mês. A lista de primeiros passos, no Início da empresa, mostra o que falta. Todas as telas ficam no menu da empresa: à esquerda no computador e no botão Menu no celular.",
          "Para ver o tour da tela da empresa de novo, use o botão no topo desta página.",
        ],
      },
      {
        id: "varias-empresas",
        p: "Posso cuidar de mais de uma empresa?",
        r: ["Sim. Uma mesma conta pode ter várias empresas, e cada empresa tem o seu próprio plano e o seu próprio teste grátis."],
      },
    ],
  },
  {
    id: "folha",
    titulo: "Funcionários e folha",
    perguntas: [
      {
        id: "cadastro",
        p: "Quais dados preciso para cadastrar um funcionário?",
        r: [
          "Obrigatórios: nome completo, CPF, data de admissão, salário e jornada semanal. PIS, nascimento, dependentes, vale-transporte e adiantamento são opcionais e podem ser completados depois.",
          "CPF, PIS, nascimento e dados bancários ficam criptografados.",
        ],
      },
      {
        id: "como-funciona-folha",
        p: "Como funciona a folha do mês?",
        r: [
          "A folha abre com todos os funcionários ativos e o salário de cada um. Você lança só o que varia no mês: horas extras, faltas, comissões. O sistema calcula INSS, IRRF, FGTS e o líquido de cada um.",
          "Depois de conferir, feche a folha. Uma folha fechada não muda mais, e os holerites e o resumo ficam disponíveis para imprimir ou salvar em PDF.",
        ],
      },
      {
        id: "meses",
        p: "Quais meses posso calcular?",
        r: [
          "De janeiro a dezembro de 2026, com as tabelas de INSS e IRRF de 2026. Os meses de 2027 serão liberados quando as tabelas de 2027 forem publicadas.",
        ],
      },
      {
        id: "rescisao",
        p: "O app calcula a rescisão?",
        r: [
          "Sim. No cadastro do funcionário, toque em Calcular rescisão e desligar. O app usa o salário e os adicionais do cadastro, as férias registradas, a média de horas extras e comissões das folhas fechadas e a 1ª parcela do 13º já paga.",
          "O resultado mostra cada verba com a conta, o FGTS (depósito, multa e saque), o prazo de pagamento e as guias. O prazo é de 10 dias corridos depois do último dia trabalhado (CLT, art. 477, § 6º); se cair em dia sem expediente bancário, o app antecipa para o dia útil anterior.",
          "Ao confirmar, o desligamento é registrado, o funcionário sai da folha do mês, e o pagamento e as guias entram em Pagamentos previstos e nos lembretes por e-mail. O demonstrativo pode ser impresso para assinatura; o desligamento ainda precisa ser enviado ao eSocial.",
        ],
      },
      {
        id: "13-ferias",
        p: "O sistema calcula 13º e férias?",
        r: [
          "Sim. O 13º sai em lote para todos, na 1ª e na 2ª parcela. As férias são calculadas por funcionário, com abono e adiantamento do 13º quando houver, e geram o recibo.",
          "Ao programar férias, a data de pagamento já vem preenchida com 2 dias úteis antes do início, considerando fins de semana e feriados nacionais. Você pode mudar se precisar.",
        ],
      },
      {
        id: "guias",
        p: "Vocês avisam os vencimentos das guias?",
        r: [
          "Sim. Ao fechar a folha, o sistema lista as guias do mês (FGTS, INSS e IRRF ou DAS) com o vencimento e envia um lembrete por e-mail antes da data.",
        ],
      },
      {
        id: "pagamentos-previstos",
        p: "Como sei quanto vou pagar nos próximos dias e meses?",
        r: [
          "Abra Pagamentos previstos, no menu da empresa. A tela junta salários, adiantamentos, pró-labore, FGTS, INSS e IRRF, 13º, férias programadas e rescisões dos próximos 90 dias, com o total dos próximos 7 e 30 dias e a agenda por semana ou por mês.",
          "Folhas fechadas e férias registradas entram com o valor calculado. Os meses sem folha são estimados com os salários de hoje, sem horas extras ou faltas. O DAS entra com a data; informe o valor médio em \"Ajustar a previsão\" para ele entrar nos totais. Lá também dá para mudar o dia do adiantamento e dizer se os salários são pagos no próprio mês ou no seguinte, o que define o vencimento do IRRF.",
          "Ao pagar, toque em \"Marcar como pago\": o valor sai dos totais a pagar. O que venceu nos últimos 30 dias sem ser marcado aparece em \"Vencidos sem marcação\".",
        ],
      },
      {
        id: "contador-planilha",
        p: "Como mando a folha para o meu contador?",
        r: [
          "Você pode dar acesso ao contador em \"Quem acessa\": ele entra com o próprio e-mail e vê a folha. Nos planos Profissional e Negócio também há a planilha da folha para o contador, com cada provento, desconto e encargo.",
        ],
      },
      {
        id: "confiavel",
        p: "Os cálculos são confiáveis?",
        r: [
          "Usamos o mesmo motor das calculadoras do site, com testes automáticos para cada regra e as tabelas oficiais do ano. Mesmo assim, convenções coletivas podem ter regras próprias: confira os valores com o seu contador antes de pagar.",
        ],
      },
    ],
  },
  {
    id: "6x1",
    titulo: "Fim da escala 6x1 e escalas",
    perguntas: [
      {
        id: "o-que-muda",
        p: "O que muda com o fim da escala 6x1?",
        r: [
          "Pela Emenda Constitucional 141/2026, a partir de 16/12/2026 a jornada máxima cai para 42 horas por semana, com 2 dias de descanso. A partir de 16/12/2027, cai para 40 horas. O salário não pode ser reduzido.",
          "Sem acordo ou convenção coletiva, a jornada diária continua limitada a 8 horas. Com 2 folgas, isso dá 40 horas por semana já em dezembro de 2026.",
        ],
      },
      {
        id: "simulador",
        p: "O que mostra a tela Transição da 6x1?",
        r: [
          "Usa o salário, a jornada e a escala de cada funcionário cadastrado para mostrar quantas horas a equipe deixa de trabalhar e quanto custa cobrir isso com hora extra ou com contratação. É uma estimativa para planejar e faz parte do plano Negócio e do teste grátis.",
        ],
      },
      {
        id: "ponto",
        p: "O sistema é um ponto eletrônico?",
        r: [
          "Não. Ele monta a escala e imprime a folha de ponto já preenchida com os dias e horários de cada funcionário, para assinatura. Não registra batidas de ponto.",
        ],
      },
    ],
  },
  {
    id: "acesso",
    titulo: "Acesso e segurança",
    perguntas: [
      {
        id: "papeis",
        p: "Quem pode acessar a minha empresa?",
        r: [
          "Só quem você convidar em \"Quem acessa\". O dono vê e faz tudo. O contador vê dados pessoais e salários, cadastra funcionários e fecha a folha. O auxiliar lança horas extras, faltas e comissões, sem ver CPF, salário ou dados bancários.",
          "O número de pessoas com acesso depende do plano: 2 no Essencial (você e mais uma), 5 no Profissional e sem limite no Negócio.",
        ],
      },
      {
        id: "seguranca",
        p: "Os dados dos meus funcionários estão seguros?",
        r: [
          "Os dados pessoais (CPF, PIS, nascimento e conta bancária) ficam criptografados. Todo acesso e toda alteração ficam registrados, e o dono pode ver esse histórico no plano Negócio.",
          "A equipe do Cálculo em Dia não vê nomes, CPFs ou salários dos seus funcionários. Se você precisar de ajuda com algo específico, pode dar um acesso temporário em \"Quem acessa\" e removê-lo depois.",
        ],
      },
      {
        id: "excluir",
        p: "Posso levar ou apagar os meus dados?",
        r: [
          "Sim. Em \"Dados da empresa\" você baixa todos os dados da empresa num arquivo ou exclui a empresa de vez, confirmando o CNPJ.",
        ],
      },
    ],
  },
  {
    id: "planos",
    titulo: "Planos e pagamento",
    perguntas: [
      {
        id: "precos",
        p: "Quanto custa?",
        r: [
          "Essencial: R$ 29 por mês, até 10 funcionários. Profissional: R$ 49 por mês, até 20 funcionários. Negócio: R$ 89 por mês até 40 funcionários e R$ 5 por funcionário acima disso.",
          "Contam só os funcionários ativos. Desligados e sócios não entram na conta.",
        ],
      },
      {
        id: "teste",
        p: "Como funciona o teste grátis?",
        r: [
          "O teste não pede cartão e libera todas as ferramentas, até 40 funcionários. A data de fim aparece no aviso da tela da empresa e na tela Plano.",
          "O teste vale uma vez por CNPJ. Se o mesmo CNPJ for cadastrado de novo, em qualquer conta, a empresa já começa pedindo um plano.",
          "Se você assinar durante o teste, a primeira cobrança só vence quando o teste acabar.",
        ],
      },
      {
        id: "fim-teste",
        p: "O que acontece quando o teste acaba?",
        r: [
          "Nada é apagado. Por 90 dias, a empresa fica em modo consulta: você vê e imprime tudo, mas só volta a lançar e alterar depois de escolher um plano.",
          "Depois de 90 dias sem plano, os dados continuam guardados, mas a tela da empresa mostra só três opções: escolher um plano, baixar os dados ou excluir a empresa.",
        ],
      },
      {
        id: "pagamento",
        p: "Como posso pagar?",
        r: [
          "Cartão de crédito, Pix (com opção de Pix Automático) ou boleto, processados pelo Asaas. Se pagar com cartão, as próximas mensalidades vão no mesmo cartão.",
        ],
      },
      {
        id: "trocar-cancelar",
        p: "Posso trocar de plano ou cancelar?",
        r: [
          "Sim, na tela Plano, a qualquer momento. Ao cancelar, o acesso continua até o fim do período já pago. Depois, a empresa fica em modo consulta por 90 dias, como no fim do teste.",
        ],
      },
    ],
  },
];

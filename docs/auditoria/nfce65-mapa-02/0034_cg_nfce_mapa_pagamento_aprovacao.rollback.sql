-- Rollback da proposta 0034. Não aplicar no banco oficial nesta sprint.

DROP TRIGGER IF EXISTS nfce_mapa_pagamento_aprovacoes_imutavel_trg
  ON nfce_mapa_pagamento_aprovacoes;
DROP FUNCTION IF EXISTS nfce_mapa_pagamento_aprovacoes_imutavel();
DROP TABLE IF EXISTS nfce_mapa_pagamento_aprovacoes;

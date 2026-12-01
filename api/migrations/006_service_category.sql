-- Categoria vira um campo próprio. Antes, uma "descrição" curta (até 30 letras) fazia o papel
-- de categoria, e não havia onde escrever o texto "Sobre este serviço".
ALTER TABLE services ADD COLUMN category text;

UPDATE services
   SET category = btrim(description), description = NULL
 WHERE description IS NOT NULL AND length(btrim(description)) <= 30;

-- Descrições iniciais dos serviços atuais (editáveis em Admin → Serviços).
UPDATE services s SET description = v.text
FROM (VALUES
  ('Coloração',
   'Cor nova da raiz às pontas, com o tom escolhido junto com você para combinar com sua pele e seu estilo. Usamos coloração profissional e finalizamos com lavagem e escova.'),
  ('Retoque de coloração',
   'Para quem já tem a cor e quer cobrir o crescimento da raiz e os fios brancos, deixando o tom uniforme de novo. O ideal é retocar a cada 30 a 45 dias.'),
  ('Corte + tratamento + finalização',
   'Corte pensado para o formato do seu rosto e o seu tipo de cabelo, seguido de um tratamento que repõe nutrição e brilho. Terminamos com a finalização para você sair do salão com o cabelo pronto.'),
  ('Cronograma capilar (3 tratamentos)',
   'Três sessões de tratamento (hidratação, nutrição e reconstrução) na ordem que o seu cabelo precisa. Devolve maciez, brilho e força aos fios ressecados ou danificados. Agende a primeira sessão; as próximas combinamos no salão.'),
  ('Hidratação + escova',
   'Máscara de hidratação profunda para fios ressecados, seguida de escova. O cabelo fica macio, com movimento e brilho.'),
  ('Progressiva – cabelo curto',
   'Alisamento que reduz o volume e o frizz e deixa os fios lisos e fáceis de arrumar no dia a dia. Valor para cabelos curtos, até a altura do queixo.'),
  ('Progressiva – cabelo médio',
   'Alisamento que reduz o volume e o frizz e deixa os fios lisos e fáceis de arrumar no dia a dia. Valor para cabelos médios, até a altura dos ombros.'),
  ('Progressiva – cabelo longo',
   'Alisamento que reduz o volume e o frizz e deixa os fios lisos e fáceis de arrumar no dia a dia. Valor para cabelos longos, abaixo dos ombros.'),
  ('Selagem',
   'Tratamento que sela a superfície dos fios para controlar o frizz e o volume sem alisar por completo. O cabelo fica alinhado, com brilho e mais fácil de pentear.')
) AS v(name, text)
WHERE s.name = v.name AND s.description IS NULL;

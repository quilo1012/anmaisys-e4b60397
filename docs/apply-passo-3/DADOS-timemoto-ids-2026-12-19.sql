-- DADOS 19/12/2026: o User ID do TimeMoto de cada funcionário ativo (BLOCO 189).
-- Precisa do BLOCO 189: o gatilho põe employee_ref = timemoto_user_id e guarda o número
-- antigo em previous_employee_ref. Colar no SQL Editor do AN Maintenance (apblxaaktftinstoidvp).
--
-- Fonte: a lista de utilizadores do TimeMoto (legacy.timemoto.com/Users), lida a 19/12/2026,
-- comparada por nome com os funcionários ativos: 226 com correspondência. 191 pelo nome
-- exacto, 31 com a grafia diferente (conferidos à mão), 3 escolhidos pelo dono (Aline 625,
-- Karen 403, Josiel Rocon 330) e 1 assumido (Kaleb Tekia 691, a conta principal). 12 ficam
-- sem ID porque não existem no TimeMoto com um nome reconhecível.
--
-- Só escreve em quem ainda não tem ID; correr duas vezes não muda nada.

begin;

with ids(employee_id, timemoto_id) as (values
  ('0f49e1b4-0ef1-423a-8cf8-b00dee8f44d1'::uuid, '7'),  -- Aleksandra Kopec
  ('650c36c6-f797-45fd-b953-36b7cb49fd74'::uuid, '12'),  -- Cesar Andrade
  ('cd608be3-856e-4125-8982-1933e32bfa07'::uuid, '28'),  -- Gidow Eltoum
  ('23dd4aaa-dd64-4089-8b9d-eee2b40a0818'::uuid, '29'),  -- Gillian Ohare
  ('0eddcfae-2c23-4a1a-9a46-d675463be752'::uuid, '50'),  -- Sergio Kozoroski
  ('b536cbfe-3f11-4f86-89be-af6f5d303244'::uuid, '58'),  -- Kevin Kormoss
  ('00a52d93-0535-44f1-aa82-5823ff2c9dd7'::uuid, '62'),  -- Abner Alex Silva
  ('429e8e02-a9ca-4869-98b5-d4253159de5a'::uuid, '63'),  -- Erick Moreira
  ('fe7172f1-f2ff-4972-bb98-783bc24a1e42'::uuid, '67'),  -- Elielton Vieira De Moraes
  ('bd5bb780-1cf4-41c2-9e24-77db79ff2d8e'::uuid, '75'),  -- Reynaldo Junior
  ('265b6598-0a0b-42da-a8cc-dfb6042b1ddd'::uuid, '82'),  -- Anderson Cavalcante
  ('38ad8a19-fe9b-448a-840b-f1b4243289bc'::uuid, '84'),  -- Claudia Prieto
  ('d7356fb9-b4d4-4338-8f89-4ad5015ddf6f'::uuid, '104'),  -- Saulo Oliveira
  ('d75b3545-cbdf-43c4-8be5-bbf449de7542'::uuid, '107'),  -- Josiley Rocon
  ('6252c457-7f23-43bf-b4a6-ca6d40fd2604'::uuid, '111'),  -- Rafael Moizes
  ('21d13247-f784-4234-9553-2965e68ad9aa'::uuid, '116'),  -- Ramao Acosta Junior
  ('5230a528-a040-4f10-bdef-a32c486646ff'::uuid, '117'),  -- Marcelo Alves De Souza
  ('0e7da8c6-1ce7-44c9-8b82-d065714ee74a'::uuid, '120'),  -- Ivan Zuccolotto
  ('5564f2c1-2ebe-4112-9623-ae4dd180e05e'::uuid, '125'),  -- Joao Passacantado
  ('cb6b5fc5-2308-453d-a99d-33c25c8c435c'::uuid, '127'),  -- Andreia
  ('1ee330b8-35de-412f-82ae-032fcd5b5580'::uuid, '129'),  -- Gabriel Rebola
  ('1b0c09fc-dc48-4516-afa5-9ec5feab56f1'::uuid, '132'),  -- Fabio Crespo
  ('9579415d-f5fb-494f-a118-bc6d9c00d053'::uuid, '135'),  -- Letica Peres
  ('0e6aedd1-4d25-45a5-9326-8d0e4d0cc04a'::uuid, '138'),  -- Eduardo H Luz
  ('68e0b058-f084-408a-b2d3-9b9ccbd85cc3'::uuid, '146'),  -- Izildo Sarto
  ('bec0873c-d8f7-4092-af1b-0b8259ebcc06'::uuid, '147'),  -- Daniel Quilo
  ('72810a25-b923-4f37-84a6-bd89f13f8b11'::uuid, '164'),  -- Alex Dias
  ('99dc8d42-b7f4-4221-9d9f-fa7231e5a975'::uuid, '176'),  -- Keslly Cazorla
  ('d03a367b-df16-4fb0-8e56-fa38e885379b'::uuid, '194'),  -- Filipe Esmera
  ('8e751d3c-6f43-42ab-991b-e8a2381654f0'::uuid, '206'),  -- Henrique Melo
  ('2c8aba0f-ed84-4fc7-acd5-9d6396a25c9d'::uuid, '211'),  -- Luciano De Campos
  ('4032c364-0023-48d9-8952-d53cac9f9fc9'::uuid, '216'),  -- Kazimieras Lazickas
  ('4250149b-e3c6-46e8-b7f9-c2b4674ef875'::uuid, '217'),  -- Gabriel Chimenez
  ('846b28a1-203d-425d-b853-ad89d27eb938'::uuid, '218'),  -- Fabricio Vieira
  ('60981f89-8424-4875-ae7e-eb987674d6cf'::uuid, '220'),  -- Christian Queiroz
  ('2fd13196-4ad2-4105-87bb-d1e227ce0133'::uuid, '222'),  -- Richard Peres
  ('db478ed4-66ef-4638-b016-d381ef969f2f'::uuid, '232'),  -- Juliano Santos
  ('4c23d124-8922-45e0-92d8-f09e9baa4434'::uuid, '234'),  -- Jefferson Filho
  ('42349fff-b3bb-4cc7-a144-93cc3b89964a'::uuid, '242'),  -- Joao Roberto Surian
  ('843d12f4-5641-4103-81dc-b23184836ac4'::uuid, '246'),  -- Nikolas Rios
  ('e9d0940a-d1fe-48f7-a5e9-9233e6bf60cd'::uuid, '247'),  -- Alexsandro De Paula
  ('a09f02ec-455a-4c28-ae34-eb77a22f75a9'::uuid, '257'),  -- Oshwaldo Stephanus
  ('07d18cdc-3d23-4e5e-8d6d-bba881e6c32c'::uuid, '264'),  -- Marcella Silva
  ('e539dd36-7044-480f-b756-453a73eff1e8'::uuid, '271'),  -- Levente Kovats
  ('28b261ad-bede-412c-8c7d-1bb11039d8d1'::uuid, '273'),  -- Christopher Dinalli
  ('373324ca-b489-44a4-af19-8bb5ec951c59'::uuid, '274'),  -- Lucas Duarte
  ('025901f7-6c29-4a47-a2cc-4cd0e465a912'::uuid, '275'),  -- Pedro De Assis
  ('c07636ab-a1b0-45a5-90b2-90e3becd6701'::uuid, '276'),  -- Muriel Galindro
  ('8aab3ea8-514b-46f9-b81c-090f154061fc'::uuid, '279'),  -- Nilmar Rodrigues
  ('c094fe88-e7d1-4f82-a0f0-cb455a1c4bad'::uuid, '284'),  -- Simone Crespo
  ('1c96ef1f-616a-4247-97c1-e85ed1063f13'::uuid, '285'),  -- Eduardo Carlos
  ('e5ee1fc2-cd83-45dd-bb4f-0f7fc396f6b7'::uuid, '286'),  -- Guilherme Machado
  ('b5eb7937-541d-4bac-800b-4a39e76425d8'::uuid, '292'),  -- Kleyve Daum
  ('17a9560c-f5e1-4413-85e1-8ae9bd405c7d'::uuid, '293'),  -- Maikon Rosa
  ('4f803b1b-8ff5-4e1b-adb2-b4f11e072d77'::uuid, '317'),  -- Ailton Junior
  ('358766fb-b3de-489a-87d1-cfbb12d51fea'::uuid, '320'),  -- Estelina
  ('b0736e73-d04c-4991-9be1-becc29dfbd63'::uuid, '321'),  -- Kelter Caye
  ('60ef2b63-cc3c-4467-b585-632c8e5acba9'::uuid, '329'),  -- Murilo Goncalves
  ('199dccc5-ff42-4581-a745-2a877705bfae'::uuid, '330'),  -- Josiel Rocon
  ('c908ccca-7401-433a-8f0c-872c918e2e2a'::uuid, '332'),  -- Ordileia Ribeirio
  ('ef36a3b1-49f1-4c77-a6ae-b12385bed909'::uuid, '341'),  -- Cainan Leonardo
  ('c37e2f4c-1b10-4aa4-911b-83a913521f91'::uuid, '345'),  -- Luciano Polos
  ('e972aa08-dafe-4d17-b019-c136eaec49d9'::uuid, '346'),  -- Alysson
  ('ceb22351-362d-47b6-923f-e9942c1d2be6'::uuid, '354'),  -- Natalia Moreli
  ('fd232d44-0df0-4986-a1db-2415b32f7f37'::uuid, '358'),  -- Rafael Tosta
  ('915be1bd-e935-4913-81ed-bf84f2501196'::uuid, '360'),  -- Henrique Cazorla
  ('61e33b71-e0d3-4cec-b7a3-56c8db28b05f'::uuid, '361'),  -- Geisel Bernardini
  ('0fb3b777-2672-4f40-872d-aa685b465b39'::uuid, '363'),  -- Vagner Costalonga
  ('81781037-f6d8-43d3-bfcf-31799601defa'::uuid, '365'),  -- Raphael Pacheco
  ('7fe5e6b6-788d-4ecc-be43-4fc56b9686f3'::uuid, '366'),  -- Karoline Goncalves
  ('06692042-ea92-4c90-ba77-d1673d88e84d'::uuid, '367'),  -- Luciana Rodrigues
  ('38161694-617e-45b6-901a-0b86fc10b27f'::uuid, '369'),  -- Emily Da Luz
  ('5a03d87f-da4e-4619-bd2b-12bc967e9bb3'::uuid, '370'),  -- Maria De Matos
  ('8afbcf05-6b58-488d-83aa-34221d9ecf22'::uuid, '377'),  -- Sergio Junior
  ('504b8571-9b13-4007-a475-e8650d7bbb64'::uuid, '389'),  -- Ezaquiel Silva
  ('a4bddadf-8d15-4d14-9836-5a74449dce9a'::uuid, '390'),  -- Nilton Filho
  ('48383d3a-d552-4747-ae14-daeadddef72c'::uuid, '394'),  -- Bruno Souza
  ('315d0b12-4255-47f4-86a5-9d1d81c0a6ae'::uuid, '396'),  -- Everton Eduardo
  ('f3fa273c-df98-4da6-9bdf-b7d35856b84c'::uuid, '397'),  -- Thiago Ribeiro
  ('9a1053fd-f047-4dd2-8c54-b2a2ad1c5653'::uuid, '398'),  -- Emerson Melquiades
  ('f368f85a-881a-4445-84bd-0c2275d12031'::uuid, '403'),  -- Karen
  ('9db28bec-72cf-462e-ab00-9541c589d215'::uuid, '404'),  -- Luciene Faria
  ('a6395c1d-d820-42ea-96f2-3b2d53cfc80e'::uuid, '405'),  -- Edson Martins
  ('fc6e47d8-b5fd-4cbb-836b-86948e151d23'::uuid, '415'),  -- Nivaldo Junior
  ('115e1e45-cc65-44b3-b24b-dfbc91cd5ae4'::uuid, '417'),  -- Daniel Almeida
  ('6e902b8e-3973-47aa-9baf-474d9b2e397d'::uuid, '420'),  -- Macelio Fernandes
  ('52423826-7a2d-4dad-aaa9-79e7551c2d9f'::uuid, '421'),  -- Anderson Frois
  ('4471faa7-09a5-46bf-b529-d421ac3cf658'::uuid, '422'),  -- Rafael Franco
  ('831d6e3c-75e1-4642-a4fa-acfe43599d75'::uuid, '423'),  -- Vinicius Almeida
  ('939ddf62-3869-43e1-b63e-cb056221a571'::uuid, '425'),  -- Gabriel Maciel
  ('f4b9626a-677f-431a-a806-963ff5d6740f'::uuid, '426'),  -- Victor Moreira
  ('37cfff2c-fdfd-451f-89b1-ea09cec7a222'::uuid, '427'),  -- Gustavo Oliveira
  ('b45f6578-6d40-4309-a4e1-3ad7f48cbf81'::uuid, '428'),  -- Guilherme Argentin
  ('b244f6df-2de9-4ed1-989e-f77ca09dc5fb'::uuid, '429'),  -- Jefferson Morello
  ('a902c474-a16e-4350-9cac-1f1894b85e69'::uuid, '433'),  -- Stetson Bertoli
  ('abfdf6b4-a315-4d21-a26a-caa34307d7cc'::uuid, '435'),  -- Gabriela Moreira
  ('a5a6fdae-f6a4-4d96-ad13-0cffa71fc17d'::uuid, '436'),  -- Adenilson Biral
  ('85bc66fb-a706-4501-88cb-733fb5b0ac36'::uuid, '446'),  -- Alex Andrade
  ('2bd2916c-d746-4dc9-92f7-d271f4e38976'::uuid, '447'),  -- Robert Martins
  ('9dba91ab-691b-422d-a5cd-fc4c119a2373'::uuid, '448'),  -- Fernando Crepalde
  ('d20b4e67-bcff-4c54-b805-e751f8c48764'::uuid, '449'),  -- Iliomar Lima
  ('52c8170d-09e0-458c-9e56-6163568609bf'::uuid, '450'),  -- Liana Tora
  ('0d132dfb-a46e-4334-8d14-67e7c9e087ef'::uuid, '451'),  -- Lucas Bombo
  ('3743130e-61cd-4f8c-b501-7149e0ba3ed3'::uuid, '452'),  -- Wilton Azevedo
  ('c1812afc-a53a-4e37-a5e6-665091cc8e20'::uuid, '453'),  -- Fausto Honorato
  ('2956da16-2eb8-45d5-b5fc-b83bf3b226c9'::uuid, '454'),  -- Wellington Silva
  ('3a417bcd-12cd-4d08-aea3-7ccef5898972'::uuid, '455'),  -- Ethan Wilmore
  ('3b41e8ee-47b5-4082-9fa3-6e8c0938f8c7'::uuid, '456'),  -- Juan Bartholo
  ('0f13a866-a5d0-4cc6-80b2-ceb2d4eb53d2'::uuid, '457'),  -- Joao Pedro Solcia
  ('e78ecaf1-3c95-4c5f-a4d9-2d004d5774c3'::uuid, '458'),  -- Leonor Lisboa
  ('27ba34d4-cbc9-4fe0-afe4-43ed564a66a8'::uuid, '461'),  -- Josimar Inocente
  ('7b66f72f-54fe-4c43-9dc1-26c4890d0b9a'::uuid, '476'),  -- Jessica Franco
  ('e68c5ded-c482-4304-881f-2b3a13d52e7c'::uuid, '478'),  -- Keicy Caye
  ('bda6f262-6018-4895-bb92-dd3f017fa2c0'::uuid, '479'),  -- Zaqueu
  ('ace3c8a4-c2be-437c-8ae9-c901ff62aa6b'::uuid, '480'),  -- Ketlyn Amorin
  ('cedf15bf-8fa4-4433-ae4e-4d87ee9d24c1'::uuid, '482'),  -- Rosana Cardozo
  ('3baae181-2b2c-4b31-b431-7b42665d154e'::uuid, '489'),  -- Wellington Segato
  ('dc0c83f4-f1f6-4ea4-80f2-267e6f15d050'::uuid, '490'),  -- Gustavo Braz
  ('28574439-2232-4bb9-a97f-7f866dc5166e'::uuid, '493'),  -- Webister Junior
  ('c0402b80-f8c7-456a-af8a-1a59fd136128'::uuid, '494'),  -- Lucas Gloor
  ('c3510ebc-2d7c-470b-a092-178be977afd3'::uuid, '495'),  -- Devalsir Filho
  ('963d4499-1851-4ccd-9d65-4a82e445ad2f'::uuid, '497'),  -- Greice
  ('0a05e696-e6e7-4eeb-a603-c39bf663160e'::uuid, '500'),  -- Ricardo Marques
  ('180e1bce-a999-417b-b89b-ba2cf9d3e1ae'::uuid, '503'),  -- Edinecson Sousa
  ('a006caa0-708d-4542-a529-bfc0f5ba13c5'::uuid, '505'),  -- Romario Casagrande
  ('468f95e7-dfcb-4900-a6ca-08dbc4d3202e'::uuid, '510'),  -- Wilma
  ('c22ec28a-3024-4832-84fc-6b619027a1f4'::uuid, '511'),  -- Raquel
  ('fb16fbbe-bdaa-485b-bf12-e68d842e380d'::uuid, '515'),  -- Wesley Paula
  ('4fc7fd79-a1e5-46d5-9716-f4a9cb8dedae'::uuid, '520'),  -- Carlos Russo
  ('ef8374bd-8445-49fa-9136-d08c31986f98'::uuid, '521'),  -- Rodrigo Vequi
  ('4694f9f9-b240-4f7b-9f57-7baf54ebf9ac'::uuid, '522'),  -- Grace Wilson
  ('34c20dc8-4b03-470f-b419-a59180a82bf4'::uuid, '524'),  -- Talita Melech
  ('084d7328-2e72-4ccb-877e-bbf0f7b746f2'::uuid, '526'),  -- Karina Braz
  ('fe300a26-3a8c-4879-b89b-e0f4dd0a09bd'::uuid, '527'),  -- Gessica
  ('a72c6417-ebf0-44c0-a784-720040bce87f'::uuid, '534'),  -- Fabio Silva
  ('1b9b8cc7-beda-47b3-acc9-95d7ebecc809'::uuid, '535'),  -- Lucas Gonzalez
  ('ede200e7-da3a-42fc-a899-9ebf3f4ea34b'::uuid, '537'),  -- Diego Camargo
  ('fbab205d-6775-4ee5-b022-4c131d3d3e8c'::uuid, '538'),  -- Icaro Martins
  ('b274bcb1-46fa-433f-84f0-4e571364f391'::uuid, '542'),  -- Carlos Geraldi
  ('0a42611f-44b4-4d45-bc58-bd5370c52c17'::uuid, '543'),  -- Sandro Vecchia
  ('2702dd67-5ae7-41e7-869d-9c531d7931f3'::uuid, '549'),  -- Ramon Oliveiraa
  ('a3155d61-8f79-4da2-b88b-7ab85c52e460'::uuid, '550'),  -- Maximiliano Santos
  ('5374d8f0-07b7-4335-92b4-1955b242abbb'::uuid, '553'),  -- Elias Soares
  ('21c8fcd2-c4c2-476d-8226-7a331690e0bd'::uuid, '555'),  -- Toni Spinelli
  ('edee14e2-9a2b-4ce3-869e-bce0bf1434fb'::uuid, '556'),  -- Mayara
  ('4592bcee-65db-42b1-a4cc-764bc8c93e0c'::uuid, '558'),  -- Thomas Rubini
  ('49d6b664-5494-41be-b83d-dad5b2cdebe6'::uuid, '560'),  -- Pedro H Carvalho
  ('805acc01-4ee3-4ba1-9674-6974e2b38319'::uuid, '562'),  -- David Goncalves
  ('5556e92f-30d8-4a90-9518-931021bdbe2b'::uuid, '565'),  -- Dimas Oliveira
  ('905b8ddd-3341-430a-a2f5-4a64e850a509'::uuid, '566'),  -- Anthony Paulo
  ('1fb1aacf-4264-4e71-8a11-5376e1507e51'::uuid, '569'),  -- Iago Sousa
  ('bfcdb158-15f9-4431-8400-709bcfcf3e9c'::uuid, '577'),  -- Romario Meneses
  ('bb2d8668-d2c4-42c6-8b92-6c22c4a7aee6'::uuid, '578'),  -- Lais Russo
  ('43cf7555-a493-4944-83b4-4ee1a1838550'::uuid, '583'),  -- Marcio Carvalho 1
  ('8da3e77a-ad83-4ac5-b0ee-2ebef438320d'::uuid, '587'),  -- Filipi Brigidi
  ('24736a42-268c-4850-a49d-d599eb3a4d9a'::uuid, '588'),  -- Lucas Santos
  ('740de978-d3a1-4782-b779-96983d36f5b4'::uuid, '606'),  -- Luiz Fernando Badejo
  ('32f2cf03-1d0a-4da8-a4a5-b16b8c6548bb'::uuid, '607'),  -- Patrick Silva
  ('e6f1ffee-2a4d-4c26-9ef1-b5d579cf2bc7'::uuid, '608'),  -- Thiago Barros
  ('6ed96ae2-5379-451f-8a51-151a999d4861'::uuid, '609'),  -- Zelmaria
  ('9dfeb566-6a36-4a5d-a3cd-38075ce0def4'::uuid, '610'),  -- Renato Ricchi
  ('757cea9d-38e8-402f-a3c6-c98a66c621e9'::uuid, '611'),  -- Andre Pereira
  ('02c7657e-f0e5-42de-9cbb-7077ca2dcf11'::uuid, '613'),  -- Rosangela Borguezan
  ('74f93961-ce73-4866-ac3c-a3d5b8f0fbd1'::uuid, '616'),  -- Alexandre Da Silva Rocha
  ('b4fe9537-3193-4969-8e12-10a34bd4b95c'::uuid, '617'),  -- Jachem Cowin
  ('6838672b-9ba4-4425-8ed4-378af6e5abd3'::uuid, '618'),  -- Jack Granite
  ('439c89c3-6964-43c1-9106-4b91c009b5d8'::uuid, '620'),  -- Rogerio Martins
  ('9407fa1e-fdd1-4088-a938-eed737e02eb2'::uuid, '623'),  -- Yuri Carmona
  ('2863dc42-a69b-4fef-9f68-6d61ea4f4023'::uuid, '625'),  -- Aline
  ('af605526-a63a-4528-b7ed-4634e4c7ed58'::uuid, '626'),  -- Thiago Souza P
  ('8853f508-a68d-4aa5-a93d-5e13e428efc5'::uuid, '631'),  -- Mariaangelica Sanches
  ('a027182e-e12a-4d71-afd6-4145f93c13a0'::uuid, '632'),  -- Ezequiel Santos
  ('c2a01d53-a5f5-4c41-ac6a-ca1662981ebc'::uuid, '633'),  -- Miguel Pereira
  ('8397d2f6-631b-40e3-8c99-3f323f30b83d'::uuid, '644'),  -- Leonardo Verdurico
  ('28fd6648-b01d-4421-815b-612e6152d5db'::uuid, '645'),  -- Felipe Pinelli
  ('57bf4fa5-8ca2-42ee-8107-7066435ad05f'::uuid, '649'),  -- Yuri Correa
  ('1d936880-39ec-41e9-b0cc-001a540e742d'::uuid, '652'),  -- Luiz Fermino
  ('a2fe1685-703f-44c1-b801-6380056769ab'::uuid, '653'),  -- Andrei Pires
  ('1a221d70-5322-45aa-83f9-292d1e616713'::uuid, '654'),  -- Felipe De Araujo
  ('39a291e2-d155-4bfe-96d9-4338d8973c44'::uuid, '655'),  -- Eduardo Belini
  ('21fba60b-718a-4041-9a52-e900b41875bf'::uuid, '657'),  -- Alice Kovac
  ('7da92970-1886-40ef-a6fe-79616a9ea5a2'::uuid, '663'),  -- Cristiano Brunetto
  ('267c571e-b047-4b99-b6c7-7ca877e12aae'::uuid, '668'),  -- Pedro Correia
  ('7f4b2d1a-5ae3-4601-a413-d8da45c22a7f'::uuid, '671'),  -- Vitor Dantas
  ('75176b9a-1d60-417d-87f7-fe9d3e0f7048'::uuid, '673'),  -- Lucas Leonel
  ('6067259d-da4d-412c-a19e-2946594d9de2'::uuid, '674'),  -- Adriano Galvao
  ('1364241d-0ea1-4e65-845c-b4418fb0bd68'::uuid, '679'),  -- Brendan Cole
  ('d246b5f7-dde6-4911-9a0b-56645d73b694'::uuid, '680'),  -- Matheus Mattos
  ('767b138f-7f09-4160-b07d-018bac2b6a02'::uuid, '681'),  -- Jordan Welsh
  ('7977aee5-dcc8-4ccd-bf3a-8f1b103496e9'::uuid, '682'),  -- John Sandison
  ('e76b083b-d8a8-4e7a-a782-e3e3f24da52b'::uuid, '685'),  -- Euler Silva
  ('619166e1-ac72-4777-8456-f27989f7cdc7'::uuid, '686'),  -- Nilson Segala
  ('7f71b9d4-25b5-4106-9c71-820b2125e688'::uuid, '691'),  -- Kaleb Tekia
  ('39af601d-5e4d-4e5a-8172-f62d7fe14d48'::uuid, '692'),  -- Dieime Dos Santos
  ('1e41c758-49af-4b1e-989e-ad47f367e44f'::uuid, '693'),  -- Thaise Gonzales
  ('7327a964-d673-4b17-812f-f9113fcb72e3'::uuid, '694'),  -- Jane Fernandez
  ('1584c602-4b41-46f3-a1ad-5df0409fbcb4'::uuid, '700'),  -- Fortune Ngwenya
  ('76246c6d-bc80-4be0-9092-d1c2bc392d45'::uuid, '711'),  -- Marcio Faustino
  ('b2deaf75-0939-45c7-8e7e-0d00f56917b9'::uuid, '712'),  -- Alessandro Tavares
  ('4383dabb-e2ba-4a79-890d-b4fae5a8682e'::uuid, '718'),  -- Harvey Terry
  ('a30ef7dc-5fd0-4345-a5b0-36c42d7182c9'::uuid, '719'),  -- Mariana Machado
  ('6546ed6f-bb0a-4ec5-b07b-c0a1966086eb'::uuid, '720'),  -- Jordan Penfold
  ('a0a8a5ff-7c61-436a-8cbc-df48f6f1a3e3'::uuid, '721'),  -- Rodrigo Segala
  ('2bcc83c4-83dc-48fa-8e82-2533af114064'::uuid, '723'),  -- Carlos Guidoni
  ('9c069409-19a9-47bc-8ad2-e3d41c48ac22'::uuid, '725'),  -- Luke Brinksman
  ('37740d1a-2c2d-42d7-b4c5-75e96af44b23'::uuid, '726'),  -- Joao Ernani Skodoski
  ('b44867fb-adfb-4941-b7ba-87f4e38c2aa4'::uuid, '728'),  -- Anderson Brandao
  ('0216ca0f-fb5d-40e0-952a-9a4c91434329'::uuid, '729'),  -- Rodrigo Teixeira
  ('1ee49379-221d-49aa-ade0-2ee50fb19a36'::uuid, '730'),  -- Fernando Fernandes
  ('6d9b7219-ab1b-420c-8154-0156b5989c97'::uuid, '731'),  -- Wilson Fagundes
  ('ae3a3e93-a272-40f3-9ed1-aafe42c3a9d8'::uuid, '732'),  -- Francisco
  ('a1758bd5-8f9f-4b49-9e15-2828d0a7949e'::uuid, '734'),  -- Stephen Gee
  ('644148b3-f266-4632-97dc-cc6ecc84c72a'::uuid, '735'),  -- Kesley Costa
  ('31cf1256-376b-4ff9-82db-f6eaf9473699'::uuid, '737'),  -- Marcio Binati
  ('ad999745-5227-4054-b99c-e80943708913'::uuid, '738'),  -- Daniel Burke
  ('1f511b1d-c5ff-41d0-b841-7bf700613e69'::uuid, '739'),  -- Kelvin Osayande
  ('94536852-bb53-499e-a49a-4b7dcbccc0e9'::uuid, '742'),  -- Oscar Tejeda
  ('7e38340b-1f49-48b9-a39e-f53d013295d5'::uuid, '743'),  -- Elisheba Fonseca
  ('ae4b7383-9598-43bf-a1df-942c4d6780ec'::uuid, '744'),  -- Jazmina Tomala
  ('4440de0d-5ca2-4c6d-8c73-65b5ecda1adf'::uuid, '745'),  -- Danilo Almeida
  ('a61bcca6-7d8b-4ef4-8727-dba862149df6'::uuid, '746'),  -- Antonio Venega
  ('5aace82a-505d-4dfe-8ccc-d0c8f9c17f22'::uuid, '748'),  -- Brenno Antunes
  ('43135fc6-588b-43f9-8664-a8d854c750f2'::uuid, '750'),  -- Gabriel Rocha
  ('cd9e4b8e-f51c-4d3a-97cc-8385cc267ef8'::uuid, '753'),  -- Diogo Couto
  ('530a2280-4260-434b-85fc-8d5e8a215872'::uuid, '754'),  -- Kassio Frota
  ('17cea231-5594-4135-bc0d-20cc82623b04'::uuid, '756')  -- Mateus Ricci
)
update public.employees e
   set timemoto_user_id = ids.timemoto_id
  from ids
 where e.id = ids.employee_id and e.active
   and coalesce(btrim(e.timemoto_user_id), '') = '';

-- Conferir antes do commit: devem ser 226 com ID, e o número igual ao ID.
select count(*) filter (where timemoto_user_id is not null) as com_id,
       count(*) filter (where timemoto_user_id is not null and employee_ref = timemoto_user_id) as numero_igual_ao_id,
       count(*) filter (where previous_employee_ref is not null) as com_numero_antigo
  from public.employees where active;

commit;

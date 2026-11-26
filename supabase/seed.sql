-- Catálogo público de rotas clássicas (dados de exemplo usados pelo app).
insert into public.classic_routes(slug,name,origin,destination,distance_km,duration_min,points,sort_order) values
('serra-do-rio-do-rastro','Serra do Rio do Rastro','Lauro Müller','Urubici',64,92,'[["Lauro Müller",0,220],["Pé da serra",22,600],["Mirante da serra",38,1420],["Bom Jardim da Serra",48,1240],["Urubici",64,915]]',1),
('rastro-da-serpente','Rastro da Serpente','Capão Bonito','Curitiba',248,240,'[["Capão Bonito",0,700],["Guapiara",35,800],["Ribeira",110,90],["Cerro Azul",180,350],["Curitiba",248,930]]',2),
('estrada-da-graciosa','Estrada da Graciosa','Curitiba','Morretes',72,110,'[["Curitiba",0,930],["Quatro Barras",26,900],["Graciosa · recantos",45,600],["Porto de Cima",62,60],["Morretes",72,10]]',3),
('rio-santos','Rio-Santos','Rio de Janeiro','Santos',490,480,'[["Rio de Janeiro",0,10],["Angra dos Reis",150,5],["Paraty",245,5],["Ubatuba",320,10],["São Sebastião",400,10],["Santos",490,5]]',4)
on conflict (slug) do nothing;

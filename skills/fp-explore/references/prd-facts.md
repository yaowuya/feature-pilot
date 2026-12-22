# prd-facts

Return `prd-product-surface-facts`, `prd-implementation-evidence`, `prd-technical-constraints`, and unanswered `prd-product-decisions`. Keep the three fact layers separate: `prd-product-surface-facts` describes what a user can currently see, operate, and perceive; `prd-implementation-evidence` records source, interface, model, call-chain, and test evidence; `prd-technical-constraints` records compatibility and cross-end change constraints. Do not infer preservation from current UI, enums, routes, APIs, or permissions, and do not promote an implementation capability into target product scope. `fp-prd-grill-me` owns interview classification and confirmation.

`prd-product-surface-facts` is the only prd-facts field safe by default for PRD prose, and only after the caller converts it to product language. `prd-implementation-evidence` stays implementation detail for later design and execution; PRD writers must not copy it into PRD prose.

Stop when the next useful product question is known. Separate current constraints from proposed behavior and leave product, permission and prototype choices to the interview.

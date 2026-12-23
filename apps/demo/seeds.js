window.seeds = {
  "ml": {
    body: "Machine learning uses examples to learn patterns that carry over to new data. The central question is how well a model handles cases it has never seen.\n\n## A useful baseline\n\nSuppose a classifier gets 94% of its predictions right. If one class accounts for 95% of the examples, always guessing that class would do better. I like to record the simplest baseline alongside every score, especially when the classes are uneven.",
    tags: ["learning", "prediction", "evaluation"]
  },
  "dl": {
    body: "Deep learning stacks trainable layers to build representations in stages. A later layer can combine simpler features into patterns that span much of the input.\n\n## From edges to objects\n\nIn an image classifier, an early filter might respond to a dark edge. A deeper layer can combine edges into textures or contours. Inspecting a few activations on the same image makes the change in scale easier to see.",
    tags: ["neural networks", "representations"]
  },
  "gnn": {
    body: "Graph neural networks learn from connected data. A node updates its representation by combining its own features with information from neighboring nodes.\n\n## Message passing\n\nIn a citation graph, each paper starts with features from its abstract. After one round of updates, its representation can include information from directly linked papers. A second round brings in papers two links away. More rounds extend the reach but can make distinct nodes look alike.",
    tags: ["graphs", "neural networks", "representations"]
  },
  "rl": {
    body: "In reinforcement learning, an agent learns how to act from the rewards it receives over time. A choice can affect rewards many steps later.\n\n## A shortcut worth trying\n\nImagine a robot that already knows a safe route through a maze. Trying a side passage costs time today, but the passage might shorten every future trip. The value of exploring depends partly on how many trips the robot has left.",
    tags: ["learning", "optimization", "decisions"]
  },
  "transformers": {
    body: "A transformer uses attention to exchange information between tokens. Each layer combines this exchange with a small network applied to each token separately.\n\n## Where order enters\n\nThe phrases “dogs chase cats” and “cats chase dogs” contain the same words. A model needs a way to distinguish their positions. Positional embeddings and rotary encodings are two ways to give a transformer information about word order.",
    tags: ["neural networks", "attention", "language"]
  },
  "attention": {
    body: "Attention lets a model weight the information it gathers from other tokens. The weights depend on both the token asking for information and the available context.\n\n## Reading the weights\n\nA query is compared with several keys. A softmax turns the resulting scores into weights that sum to one. The output is a weighted average of the corresponding value vectors. A large weight alone says little about the size of that value vector.",
    tags: ["attention", "linear algebra", "language"]
  },
  "embeddings": {
    body: "An embedding represents an object as a vector. Its usefulness depends on whether nearby vectors correspond to objects that are similar for the task at hand.\n\n## A quick inspection\n\nChoose a few papers from different fields and inspect their nearest neighbors. Do papers cluster by subject, writing style, or publication venue? Each pattern reveals something about the representation, and only some will help with a literature search.",
    tags: ["vectors", "representations", "search"]
  },
  "cnn": {
    body: "Convolutional networks reuse a small set of learned filters across an input. A filter that detects an edge in one part of an image can detect it elsewhere.\n\n## Receptive field\n\nA single 3 by 3 filter sees nine input positions. Stack two such layers at stride one and a central output can depend on a 5 by 5 patch. The receptive field grows while each individual filter stays small.",
    tags: ["neural networks", "vision", "representations"]
  },
  "generative": {
    body: "Generative models learn patterns in a data distribution so they can produce new samples. Different approaches break the sampling problem into different steps.\n\n## Two ways to generate\n\nA language model can draw one token at a time, conditioning each draw on the preceding text. An image diffusion model can start with noise and gradually refine the entire image. Both approaches turn a complicated sampling problem into a sequence of simpler predictions.",
    tags: ["generative models", "probability", "sampling"]
  },
  "learning": {
    body: "Representation learning discovers useful features from data. A good representation makes the distinctions we care about easier for a downstream model to recover.\n\n## A linear probe\n\nFreeze a trained encoder and fit a linear classifier on its outputs. If the classifier performs well on held-out examples, the target information is easy to recover with a linear boundary. A poor score leaves open the possibility of a more complicated boundary.",
    tags: ["representations", "learning", "evaluation"]
  },
  "math": {
    body: "Mathematics studies patterns and relationships through precise definitions and reasoning. A useful abstraction often connects problems that look unrelated.\n\n## One object, several views\n\nA network of cities can be drawn as a graph, stored as a matrix, or explored through a random walk. Each view makes a different question easier to ask. I use the drawing for routes, the matrix for computations, and the walk for long-run behavior.",
    tags: ["foundations", "graphs", "linear algebra"]
  },
  "linalg": {
    body: "Linear algebra studies vectors, vector spaces, and the maps that preserve addition and scaling. A matrix describes one such map in chosen coordinates.\n\n## Reading the columns\n\nTo understand a two-dimensional transformation, start with the two standard basis vectors. Their images are the columns of the matrix. Draw those columns and the parallelogram they span. Its area shows how much the transformation scales a unit square.",
    tags: ["vectors", "matrices", "linear algebra"]
  },
  "graphs": {
    body: "Graph theory studies objects and their connections. Vertices represent the objects, while edges record the particular relationship we want to investigate.\n\n## The meaning of an edge\n\nTwo papers can be connected because one cites the other or because they share an author. Citations have a direction. Shared authorship is symmetric. The same set of papers produces two different graphs and two different answers to the question of which paper is central.",
    tags: ["graphs", "networks", "foundations"]
  },
  "calculus": {
    body: "Calculus connects local rates of change with accumulated quantities. Derivatives describe how a function changes nearby, while integrals add contributions over a range.\n\n## A walk by the lake\n\nA GPS trace records position over time. The slope of a position curve gives velocity along an axis. Integrating that velocity recovers displacement. To recover total distance along the route, integrate speed instead, so a return trip adds to the total.",
    tags: ["calculus", "foundations"]
  },
  "opt": {
    body: "Optimization searches for a choice that minimizes or maximizes an objective under given constraints. In machine learning, the choices are often model parameters.\n\n## Step size matters\n\nImagine descending a narrow valley with steep sides and a gently sloping floor. A large step can send you bouncing between the walls. A small one can make progress along the valley painfully slow. Rescaling coordinates can change that tradeoff.",
    tags: ["optimization", "calculus", "learning"]
  },
  "eigen": {
    body: "An eigenvector is a nonzero vector that a linear map scales by a single number. That number, the eigenvalue, describes the effect along that direction.\n\n## Repeated transformations\n\nSuppose a matrix doubles horizontal components and halves vertical ones. Its eigenvalues are 2 and 0.5. Apply the matrix several times to a vector with both components and the horizontal component soon dominates. The two scaling factors explain the long-run behavior.",
    tags: ["matrices", "linear algebra", "vectors"]
  },
  "matrices": {
    body: "Matrix factorization writes one matrix as a product of simpler matrices. The choice of factors determines which patterns are easy to see or compute.\n\n## A compact approximation\n\nThe singular value decomposition orders directions by their singular values. Keeping only the leading terms gives a lower-rank approximation. For a grayscale image, try comparing the storage cost and visual quality as the number of retained terms increases.",
    tags: ["matrices", "linear algebra", "representations"]
  },
  "spectral": {
    body: "Spectral graph theory connects the structure of a network with the eigenvalues and eigenvectors of matrices built from its edges.\n\n## Counting components\n\nFor an undirected graph with positive edge weights, the number of zero eigenvalues of its combinatorial Laplacian equals the number of connected components. Two completely disconnected triangles give two zero eigenvalues. Add one edge between them and only one zero eigenvalue remains.",
    tags: ["graphs", "linear algebra", "matrices"]
  },
  "stats": {
    body: "Statistics uses data to describe variation and draw conclusions under uncertainty. The way observations are collected shapes which conclusions are reasonable.\n\n## A sampling question\n\nSuppose I want to estimate how long people spend reading each day. A survey conducted at the library will miss many people who rarely read. Collecting more responses at the same location can make the estimate more precise while leaving the selection bias intact.",
    tags: ["statistics", "sampling", "uncertainty"]
  },
  "bayes": {
    body: "Bayesian inference updates uncertainty about a quantity as evidence arrives. The posterior combines prior beliefs with the likelihood of the observed data.\n\n## A coin example\n\nStart with a uniform prior on the probability of heads. Observe seven heads and three tails in ten independent flips. The posterior is a Beta distribution with parameters 8 and 4. Its mean is two thirds, a little closer to one half than the observed fraction.",
    tags: ["bayesian", "probability", "uncertainty"]
  },
  "probability": {
    body: "Probability gives a mathematical language for uncertain outcomes. A conditional probability describes the chance of an event given some additional information.\n\n## Changing the sample space\n\nRoll a fair six-sided die. The chance of rolling a six is one in six. Now suppose someone tells you the roll was even. Only three equally likely outcomes remain, and the chance of a six becomes one in three.",
    tags: ["probability", "uncertainty", "foundations"]
  },
  "inference": {
    body: "Causal inference asks what would change under an intervention. An observed association can arise because a third factor influences both quantities.\n\n## A weather example\n\nOn hot days, ice cream sales rise and more people visit the beach. A graph with temperature pointing to both variables explains why the two can move together. Comparing days with similar weather can help separate that shared influence from other explanations.",
    tags: ["causality", "graphs", "statistics"]
  },
  "markov": {
    body: "A Markov chain models transitions between states. Given the current state, the distribution of the next state is independent of the earlier path.\n\n## A walk through notes\n\nStart at a note and follow one of its links uniformly at random. Repeat the rule at every step. On a connected undirected graph, the long-run fraction of visits to a note is proportional to its degree. Highly connected notes naturally attract more visits.",
    tags: ["probability", "graphs", "sampling"]
  },
  "distribution": {
    body: "A probability distribution describes how probability is spread across possible outcomes. Its shape can reveal patterns that a single average conceals.\n\n## Same mean, different stories\n\nOne bus arrives every ten minutes. Another alternates between gaps of two and eighteen minutes. Both have a mean gap of ten minutes. Someone arriving at a random time is more likely to land in a long gap, so the second service feels less frequent.",
    tags: ["probability", "statistics", "uncertainty"]
  },
  "sampling": {
    body: "Monte Carlo methods approximate quantities by averaging over random samples. They are especially useful when a direct calculation involves many dimensions.\n\n## Estimating an area\n\nDraw points uniformly in a square with a circle inscribed inside it. Count the fraction that fall inside the circle. Multiplying that fraction by four estimates π. With independent draws, reducing the standard error by half typically takes four times as many points.",
    tags: ["sampling", "probability", "simulation"]
  },
  "regression": {
    body: "Regression models how a numerical outcome varies with one or more predictors. A fitted line offers a simple first description of that relationship.\n\n## Inspect the residuals\n\nAfter fitting a line, plot the observed values minus the fitted values against the predictions. A curved pattern suggests the line missed some structure. A widening fan suggests the size of the errors changes across the range of predictions.",
    tags: ["statistics", "prediction", "evaluation"]
  },
  "cs": {
    body: "Computer science studies computation, from the limits of what can be solved to the practical cost of representing and processing information.\n\n## Two questions for every algorithm\n\nFirst, why does the procedure give the right answer for every valid input? Second, how do its time and memory requirements grow with the input? A convincing solution needs both arguments. A few quick examples can help find mistakes before attempting a proof.",
    tags: ["algorithms", "foundations", "complexity"]
  },
  "algorithms": {
    body: "An algorithm specifies a sequence of operations for solving a problem. A useful design insight can remove most of the work a direct approach would require.\n\n## Halving the search space\n\nBinary search exploits the order of a sorted list. Comparing the target with the middle element rules out roughly half the remaining candidates each time. Even a list of a million items takes only about twenty comparisons to search.",
    tags: ["algorithms", "search", "complexity"]
  },
  "data": {
    body: "A data structure organizes information around the operations a program needs to perform. Faster access often comes at the cost of extra space or slower updates.\n\n## Storing a graph\n\nAn adjacency matrix makes it easy to check whether two nodes share an edge, but it reserves space for every possible pair. An adjacency list records actual neighbors and is often a better fit for a sparse network.",
    tags: ["algorithms", "graphs", "complexity"]
  },
  "complexity": {
    body: "Complexity theory studies the resources needed to solve computational problems. Growth rates let us compare approaches across different input sizes.\n\n## The cost of all pairs\n\nA collection of 100 notes contains 4,950 distinct unordered pairs. At 1,000 notes the count rises to 499,500. A tenfold increase in the number of notes produces roughly a hundredfold increase in pair comparisons. That is the practical cost of quadratic growth.",
    tags: ["complexity", "algorithms", "foundations"]
  },
  "distributed": {
    body: "Distributed systems coordinate work across computers that communicate by sending messages. A central difficulty is deciding what to do when a reply is delayed.\n\n## An ambiguous timeout\n\nA client saves a note but never receives confirmation. The server might have saved the note before the reply was lost. Repeating the request with the same unique operation identifier lets the server recognize a retry and avoid creating a duplicate.",
    tags: ["networks", "systems", "reliability"]
  },
  "search": {
    body: "Graph traversal visits vertices by following edges. The order in which waiting vertices are processed determines how the search spreads through a network.\n\n## Breadth or depth\n\nBreadth-first search uses a queue and reaches vertices in layers of increasing distance. It finds a shortest path when each edge has equal cost. Depth-first search follows one branch until it must backtrack, a useful pattern for exploring dependencies.",
    tags: ["graphs", "search", "algorithms"]
  },
  "networks": {
    body: "Network science studies how patterns of connection shape the behavior of a system. Different measures of importance can single out very different vertices.\n\n## A bridge between groups\n\nImagine two tightly connected research groups with just one collaboration between them. The researchers on that link may have few collaborators of their own. Yet many shortest paths pass through both of them, giving them high betweenness centrality.",
    tags: ["networks", "graphs", "systems"]
  },
  "info": {
    body: "Information theory measures uncertainty and the cost of describing outcomes. Entropy is the average information gained when an outcome is revealed.\n\n## Predictability and compression\n\nA fair coin produces one bit of entropy per independent flip. A coin that almost always lands heads produces less. Over a long sequence, a good compression scheme can exploit that predictability and use fewer bits per flip on average.",
    tags: ["probability", "information", "foundations"]
  },
  "bio": {
    body: "Computational biology uses mathematical models and algorithms to study living systems. A single biological object can have several useful computational representations.\n\n## Three views of a protein\n\nA sequence records the order of amino acids. A set of coordinates describes a three-dimensional structure. A graph can highlight which residues lie close together in space. Each view preserves different information, so the research question should guide the choice.",
    tags: ["biology", "representations", "proteins"]
  },
  "proteins": {
    body: "Protein classification groups proteins according to properties such as their structure, evolutionary history, or function. These groupings need not coincide.\n\n## Reading a label\n\nA structural class describes how parts of a protein are arranged in space. A functional label describes a role the protein plays. A protein may have several roles, so a single label can hide important distinctions. I record what each label means before comparing results across datasets.",
    tags: ["proteins", "classification", "biology"]
  },
  "folding": {
    body: "Protein folding describes how a chain of amino acids adopts a three-dimensional arrangement. The folded state usually includes a range of related conformations.\n\n## A landscape metaphor\n\nThink of each possible conformation as a point on a landscape whose height represents free energy. A broad valley can contain many similar structures. The picture helps explain how a protein can retain its overall shape while individual regions continue to move.",
    tags: ["proteins", "structure", "biology"]
  },
  "genomics": {
    body: "Genomics studies the complete genetic material of organisms. It considers how genes, regulatory regions, and other sequences are organized across a genome.\n\n## Reading a genome browser\n\nA genome browser places several layers of information along the same coordinate axis. One layer may show gene boundaries and another may show regions shared across species. The common axis makes it possible to ask which features occupy the same stretches of the genome.",
    tags: ["genomics", "biology", "visualization"]
  },
  "dna": {
    body: "DNA sequencing determines the order of bases in DNA. The resulting letters are measurements, and uncertainty can vary from one position to the next.\n\n## What a read represents\n\nA sequencing read describes a stretch of DNA observed by an instrument. Its sequence gives the inferred bases. Associated quality scores summarize confidence in those observations. Two reads can contain the same letters while carrying different levels of uncertainty.",
    tags: ["genomics", "uncertainty", "biology"]
  },
  "systems": {
    body: "Systems biology studies how interactions among components give rise to behavior at the level of a whole system. Feedback is a recurring theme.\n\n## Thinking in loops\n\nIn a negative feedback loop, an increase in one quantity eventually triggers a response that counteracts the increase. A thermostat is a familiar analogy. The timing matters too. A delayed response can produce oscillations even when the feedback tends to restore balance.",
    tags: ["systems", "biology", "networks"]
  },
  "pathways": {
    body: "Biological pathways describe connected events in a living system. A pathway diagram selects a small set of relationships from a larger network.\n\n## Reading the legend\n\nAn arrow can represent a chemical transformation, a regulatory influence, or the movement of a molecule between locations. Before interpreting a path through a diagram, check the meaning of each edge. The same visual connection can express quite different biological relationships.",
    tags: ["networks", "biology", "graphs"]
  },
  "structure": {
    body: "Protein structure describes the spatial organization of a protein, from local patterns in the backbone to the arrangement of several interacting chains.\n\n## Levels of organization\n\n- Primary structure records the order of amino acids.\n- Secondary structure includes local patterns such as helices and sheets.\n- Tertiary structure describes the overall arrangement of a single chain.\n- Quaternary structure describes how multiple chains fit together in a larger assembly.",
    tags: ["proteins", "structure", "biology"]
  }
};

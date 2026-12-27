# next-site.bin

Weights of the model that ranks which site is opened next (718,795 parameters, float32). Code that runs it: `src/ml/nextsite`.

**Licence: [CC BY-NC 4.0](https://creativecommons.org/licenses/by-nc/4.0/), not MIT.** Attribution required, non-commercial use only. It applies to this file; the rest of the repository stays MIT. To use Augur commercially, remove this file (Augur then ranks with its on-device model) or train a replacement on data that allows it.

Trained on the browsing of 1,253 people (another 157 were used for validation and 157 for testing) from:

> Juhi Kulshrestha, Marcos Oliveira, Orkut Karaçalık, Denis Bonnay, Claudia Wagner. *Web Routineness and Limits of Predictability: Investigating Demographic and Behavioral Differences Using Web Tracking Data.* ICWSM 2021. [arXiv:2012.15112](https://arxiv.org/abs/2012.15112). Data: [Zenodo 4757574](https://zenodo.org/records/4757574), CC BY-NC 4.0.

Changes: the data was turned into 33 numbers per candidate site and 9 per visit (times, counts, transitions) and used to train this model. No site name, address or title goes into the model, and none can be read from this file.

const concise = {
    又再次: '再次', 又重新: '重新', 再一次重新: '重新', 再次重申: '重申',
    目前现在: '目前', 迄今为止目前: '迄今', 最终的结果: '结果',
    亲眼目睹: '目睹', 亲身亲历: '亲历', 免费赠送: '赠送', 提前预订: '预订',
    事先预先: '预先', 预先估计: '估计', 共同合作: '合作', 互相交流: '交流',
    大约左右: '大约', 基本上大致: '大致', 主要原因是因为: '主要原因是',
    原因是因为: '原因是', 之所以是因为: '是因为', 过去的历史: '历史',
    在我个人看来: '在我看来', 我个人认为: '我认为', 每一个人都: '每个人都',
    值得一提的一点是: '值得一提的是', 以及还有: '以及', 必须要: '必须',
    从来没有过的第一次: '第一次', 一直以来都: '一直', 完全彻底: '彻底',
    截止到目前为止: '截至目前', 截至到目前为止: '截至目前',
    到目前为止: '至今', 尽我最大的努力: '尽力', 在此期间内: '在此期间',
};
export const patterns = [
    {
        id: 'era', category: 'opening',
        pattern: /^(?:在(?:当今|如今)?这个(?:快节奏|瞬息万变|日新月异|信息爆炸|飞速发展|充满机遇与挑战)的时代|在(?:当今|如今)(?:这个)?(?:社会|世界|时代)|随着(?:时代的进步|社会的(?:不断|飞速|快速)?发展|(?:科技|技术|互联网)的(?:飞速|不断|快速|迅猛)发展))[,，][ \t]*(?=\S)/g,
        reason: '宽泛的时代背景没有交代具体的时间或场景。',
        advice: '删去这句铺垫，直接从后面的细节写起。',
        exception: '下文确实要对比两个时代时，可以保留，并点明年份或变化。',
        replacement: '',
    },
    {
        id: 'preface', category: 'opening',
        pattern: /^(?:众所周知|毋庸置疑|不可否认(?:的是)?|不得不说|不难发现|显而易见(?:的是)?|相信大家都知道|想必大家都知道|大家都知道|我们都知道|毫无疑问|值得一提的是)[,，][ \t]*(?=\S)/g,
        reason: '这段起笔先替读者表了态，推迟了真正要说的事。',
        advice: '直接写出判断。若它需要证据，再交代出处。',
        exception: '在演讲中唤起听众的共同记忆，或要反驳这一共识时，可以保留。',
        replacement: '',
    },
    {
        id: 'duplicate-meaning', category: 'redundant',
        pattern: new RegExp(Object.keys(concise).sort((a, b) => b.length - a.length).join('|'), 'g'),
        reason: '这里有些词义重复，读起来有些拖沓。',
        advice: '删去重复的部分，再读一遍看语气是否合适。',
        exception: '对话、口语转写或有意加强语气时，重复也能传递情绪。',
        replacement: phrase => concise[phrase],
    },
    {
        id: 'approximation', category: 'redundant',
        pattern: /(?:大约|约莫|大概)[0-9零〇一二三四五六七八九十百千万两点.]{1,12}(?:个(?:小时|月|人)?|分钟|公里|岁|名|年|天|元|米|本|次|人|页|小时|吨|件|箱|家|只|张)?左右/g,
        reason: '数字前后都在表示估算。',
        advice: '删掉后面的“左右”，保留前面的估算词。',
        exception: '逐字记录口头发言时，应当忠于原话。',
        replacement: phrase => phrase.slice(0, -2),
    },
    {
        id: 'light-verb', category: 'redundant',
        pattern: /进行(?:了)?(?:一次|一番|深入的|详细的)?(?:交谈|讨论|沟通|分析|调查|说明|研究|检查|整理|比较|修改|思考)(?!的|工作|活动|会|时)/g,
        reason: '“进行”后面的词本身就可以作动词。',
        advice: '试试直接用动词，注意保留次数和时态。',
        exception: '“进行”表示进度，或后面接正式活动名称时，不必精简。',
        replacement: phrase => {
            const verb = phrase.slice(-2);
            const qualifier = phrase.slice(2, -2);
            const manner = qualifier.match(/深入|详细/)?.[0] ?? '';
            return manner + verb + qualifier.replace(/深入的|详细的/, '');
        },
    },
    {
        id: 'importance', category: 'vague',
        pattern: /(?:(?:有着?|具有|起着?|发挥着?|扮演着?)?(?:至关重要|不可替代|不可或缺|举足轻重|极其重要|十分重要|非常重要|重要而深远|重要)的(?:重要)?(?:作用|意义|角色|地位)|具有(?:重大|深远)意义|意义重大|至关重要|不言而喻)/g,
        reason: '只说“重要”，读者还看不出谁受到了什么影响。',
        advice: '用一件具体的事写出变化，或让下一句的例子自己说明。',
        exception: '前文已经给出具体影响，这里只作简短概括时可以保留。',
    },
    {
        id: 'slogan', category: 'vague',
        pattern: /(?:全面赋能|深度赋能|协同赋能|多措并举|凝心聚力|提质增效|形成合力|共创美好未来|携手共进|砥砺前行|注入(?:了)?(?:新的?|强劲)(?:活力|动能|动力)|谱写(?:了)?(?:崭)?新篇章|迈上(?:了)?新台阶|取得(?:了)?显著成效|实现(?:了)?质的飞跃|产生(?:了)?深远的影响|带来(?:了)?前所未有的(?:机遇|挑战))/g,
        reason: '这句话换到别的场景也能成立，读者很难想象发生了什么。',
        advice: '写清是谁做了什么。谈成效时，补一个可以核对的前后变化。',
        exception: '固定口号、标题或组织的正式用语可以按原文保留。',
    },
    {
        id: 'hedge', category: 'vague',
        pattern: /(?:从某种(?:意义|程度)上(?:来)?(?:说|讲)|在一定程度上|在某种程度上|从某种角度来看)[，,]?/g,
        reason: '这处限定没有说清结论在哪些条件下成立。',
        advice: '写明限制条件、适用范围或不确定之处。',
        exception: '证据有限时可以保留谨慎语气，避免把推测写成定论。',
    },
];
export const repeatedHead = {
    id: 'same-start', category: 'rhythm',
    reason: '连续三句或更多句子用相同的词开头，节奏容易变得单一。',
    advice: '试试合并同类内容，或从动作、物件写起。',
    exception: '排比、诗歌和回忆中的反复可以有意制造节奏。',
};
export const repeatedFrame = {
    id: 'same-frame', category: 'rhythm',
    reason: '相邻两句用了同一个转折或递进结构。',
    advice: '保留更有力的一组，另一句直接说结论。',
    exception: '对照两组相似事实时，并列句式有助于读者比较。',
};
export const repeatedSentence = {
    id: 'same-sentence', category: 'rhythm',
    reason: '相邻的两句话完全相同，可能是粘贴时多出了一句。',
    advice: '检查是否需要删除后一处。',
    exception: '对白、回声或刻意反复时可以保留。',
};
export const rules = [...patterns, repeatedHead, repeatedFrame, repeatedSentence];
export const ruleIds = rules.map(rule => rule.id);

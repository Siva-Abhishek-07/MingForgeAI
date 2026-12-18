const { isAnyAiConfigured, generateWithTimeout } = require('../config/gemini');

function safeParseJson(rawText) {
  if (!rawText) return null;
  const cleaned = String(rawText)
    .replace(/^```json\s*/i, '')
    .replace(/^```\s*/i, '')
    .replace(/```\s*$/i, '')
    .trim();
  try {
    return JSON.parse(cleaned);
  } catch {
    const match = cleaned.match(/\{[\s\S]*\}|\[[\s\S]*\]/);
    if (match) {
      try {
        return JSON.parse(match[0]);
      } catch {
        return null;
      }
    }
    return null;
  }
}

const VALID_SYMBOLS = new Set([
  'resistor',
  'capacitor',
  'inductor',
  'voltage_source',
  'ground',
  'diode',
  'transistor',
  'switch',
  'motor_armature',
  'field_winding',
  'commutator',
  'brush',
  'transformer_core',
  'logic_and',
  'logic_or',
  'logic_not',
  'node_junction',
  'shaft',
  'gear',
  'piston',
  'cylinder',
  'beam',
  'support_pin',
  'support_roller',
  'load_arrow',
  'block',
  'database',
  'oval',
  'diamond',
]);

/**
 * DiagramTypeClassifier:
 * Dynamically determines whether a subtopic or exam question needs a technical diagram
 * across any academic branch (Electrical, Mechanical, Civil, CS/IT, Physics, Chemistry, etc.).
 */
function classifyDiagramRequirement({ subject = '', topic = '', questionText = '' }) {
  const combined = `${subject} ${topic} ${questionText}`.toLowerCase();

  // Purely non-visual / administrative queries
  if (/\b(syllabus\s+credits|course\s+outcomes\s+list|grading\s+policy)\b/.test(combined)) {
    return { requiresDiagram: false, category: 'none', suggestedViews: [] };
  }

  if (
    /\b(dc\s*machine|dc\s*motor|dc\s*generator|induction\s*motor|synchronous|transformer|armature|commutator|stator|rotor)\b/.test(
      combined
    )
  ) {
    return {
      requiresDiagram: true,
      category: 'machine_construction',
      suggestedViews: ['Detailed Labeled', 'Construction', 'Working Principle', 'Circuit / Schematic', 'Cross-Sectional'],
    };
  }

  if (
    /\b(circuit|rectifier|inverter|amplifier|op-amp|transistor|mosfet|bjt|diode|resistor|capacitor|inductor|kirchhoff|thevenin|logic\s*gate|flip-flop|multiplexer|bridge)\b/.test(
      combined
    )
  ) {
    return {
      requiresDiagram: true,
      category: 'electrical_circuit',
      suggestedViews: ['Circuit / Schematic', 'Detailed Labeled', 'Working Principle', 'Block Diagram'],
    };
  }

  if (
    /\b(engine|ic\s*engine|carnot|rankine|thermodynamic|gear|turbine|boiler|pump|compressor|kinematic|cam|mechanism|lathe)\b/.test(
      combined
    )
  ) {
    return {
      requiresDiagram: true,
      category: 'mechanical_system',
      suggestedViews: ['Construction', 'Cross-Sectional', 'Working Principle', 'Detailed Labeled'],
    };
  }

  if (/\b(beam|truss|cantilever|shear\s*force|bending\s*moment|reinforcement|column|footing|slab|surveying|theodolite)\b/.test(combined)) {
    return {
      requiresDiagram: true,
      category: 'civil_structure',
      suggestedViews: ['Detailed Labeled', 'Cross-Sectional', 'Conceptual'],
    };
  }

  if (
    /\b(architecture|schema|er\s*model|entity|relational|b\+?tree|tree|graph|network|topology|pipeline|cpu|os|scheduling|tcp|osi|uml|flowchart|database|normalization)\b/.test(
      combined
    )
  ) {
    return {
      requiresDiagram: true,
      category: 'cs_architecture',
      suggestedViews: ['Detailed Labeled', 'Block Diagram', 'Conceptual', 'Working Principle'],
    };
  }

  // General engineering/science fallback: still allow dynamic diagram generation if question asks for diagram or process
  const explicitlyAsked = /\b(diagram|draw|sketch|construct|circuit|labelled|labeled|architecture|schematic|flow)\b/.test(
    combined
  );
  return {
    requiresDiagram: explicitlyAsked || combined.trim().length > 5,
    category: 'scientific_diagram',
    suggestedViews: ['Conceptual', 'Detailed Labeled', 'Working Principle'],
  };
}

/**
 * TextbookDiagramExtractor / DiagramRetrievalService:
 * Searches uploaded textbook PDFs for verified figure references and page numbers.
 * Never fabricates page citations or claims AI diagrams are original textbook figures.
 */
function retrieveOrExtractTextbookDiagram({ syllabus, bookTitle, subtopicTitle, topicTitle }) {
  const uploaded = (syllabus?.uploadedTextbooks || []).find(
    (b) => !bookTitle || b.bookTitle?.toLowerCase() === bookTitle.toLowerCase()
  );
  if (!uploaded || !Array.isArray(uploaded.chunks) || uploaded.chunks.length === 0) {
    return {
      found: false,
      sourceType: 'ai_generated',
      message: `No uploaded textbook PDF available for "${bookTitle || 'selected textbook'}". Generating an original technically accurate AI diagram.`,
    };
  }

  const terms = `${subtopicTitle} ${topicTitle}`
    .toLowerCase()
    .split(/[^a-z0-9]+/)
    .filter((w) => w.length > 2);

  let bestChunk = null;
  let bestScore = 0;

  for (const ch of uploaded.chunks) {
    const txt = String(ch.text || '').toLowerCase();
    const hasFigure = /\b(fig\.?|figure|diagram|circuit|schematic|construction)\b/.test(txt);
    let score = hasFigure ? 2 : 0;
    for (const t of terms) {
      if (txt.includes(t)) score += 1;
    }
    if (score > bestScore) {
      bestScore = score;
      bestChunk = ch;
    }
  }

  if (bestChunk && bestScore >= 3) {
    return {
      found: true,
      sourceType: 'textbook_referenced',
      bookTitle: uploaded.bookTitle,
      chapterTitle: bestChunk.chapterTitle || '',
      pageNumber: bestChunk.pageNumber || null,
      excerpt: String(bestChunk.text || '').slice(0, 600),
      message: `Verified figure reference found in "${uploaded.bookTitle}"${bestChunk.pageNumber ? ` (p. ${bestChunk.pageNumber})` : ''}. Rendering original interactive schematic aligned with textbook description.`,
    };
  }

  return {
    found: false,
    sourceType: 'ai_generated',
    message: `No explicit diagram match found in "${uploaded.bookTitle}". Generating an original technically accurate AI diagram.`,
  };
}

/**
 * DiagramValidationService:
 * Validates structural integrity, component definitions, connection endpoints, and symbol types.
 */
function validateTechnicalDiagram(diagram) {
  if (!diagram || !diagram.requiresDiagram) {
    return { isValid: true, status: 'not_required', notes: [] };
  }

  const notes = [];
  const components = Array.isArray(diagram.components) ? diagram.components : [];
  const connections = Array.isArray(diagram.connections) ? diagram.connections : [];

  if (components.length < 2) {
    notes.push('Fewer than 2 components generated; diagram may be incomplete.');
  }

  const ids = new Set();
  const cleanComponents = [];
  for (let i = 0; i < components.length; i++) {
    const c = components[i];
    const id = String(c.id || `c${i + 1}`);
    if (ids.has(id)) continue;
    ids.add(id);
    if (!c.name || !c.function) {
      notes.push(`Component "${id}" is missing a name or functional description.`);
    }
    cleanComponents.push({
      id,
      name: String(c.name || `Component ${i + 1}`).slice(0, 48),
      symbolType: VALID_SYMBOLS.has(c.symbolType) ? c.symbolType : 'block',
      function: String(c.function || 'Core functional element').slice(0, 220),
      position: String(c.position || 'Diagram stage').slice(0, 80),
      interaction: String(c.interaction || 'Connects to adjacent stage').slice(0, 180),
      callout: String(c.callout || i + 1),
    });
  }

  const cleanConnections = connections
    .filter((conn) => ids.has(String(conn.from)) && ids.has(String(conn.to)) && String(conn.from) !== String(conn.to))
    .map((conn) => ({
      from: String(conn.from),
      to: String(conn.to),
      label: String(conn.label || '').slice(0, 32),
      flowDirection: ['forward', 'bidirectional', 'none'].includes(conn.flowDirection) ? conn.flowDirection : 'forward',
      signalType: ['current', 'magnetic_flux', 'mechanical_force', 'data', 'fluid'].includes(conn.signalType)
        ? conn.signalType
        : 'data',
    }));

  if (cleanConnections.length === 0 && cleanComponents.length >= 2) {
    notes.push('No explicit connections between components; added sequential fallback links.');
    for (let i = 0; i < cleanComponents.length - 1; i++) {
      cleanConnections.push({
        from: cleanComponents[i].id,
        to: cleanComponents[i + 1].id,
        label: '',
        flowDirection: 'forward',
        signalType: diagram.diagramCategory === 'electrical_circuit' ? 'current' : 'data',
      });
    }
  }

  const status = notes.length === 0 ? 'verified_structure' : 'ai_generated_review_recommended';

  return {
    isValid: cleanComponents.length >= 2,
    status,
    notes,
    diagram: {
      ...diagram,
      components: cleanComponents,
      connections: cleanConnections,
      validationStatus: status,
      validationNotes: notes,
    },
  };
}

/**
 * TechnicalDiagramGenerator + DiagramExplanationGenerator:
 * Generates an engineering-accurate, multi-view, interactive technical diagram + working steps.
 */
async function generateTechnicalDiagram({
  subject = '',
  topic = '',
  subtopic = '',
  questionText = '',
  textbookTitle = '',
  textbookRef = null,
}) {
  const classification = classifyDiagramRequirement({
    subject,
    topic: `${topic} ${subtopic}`,
    questionText,
  });

  if (!classification.requiresDiagram) {
    return { requiresDiagram: false, diagramCategory: 'none' };
  }

  const allowedSymbolsList = Array.from(VALID_SYMBOLS).join(' | ');
  const contextExcerpt = textbookRef?.found && textbookRef.excerpt ? `\nTextbook Reference Excerpt:\n${textbookRef.excerpt}` : '';

  if (isAnyAiConfigured()) {
    try {
      const prompt = `You are MindForge AI's Principal Engineering & Science Illustrator.
Generate a technically accurate, structured diagram specification for:
- Subject: ${subject}
- Topic / Subtopic: ${topic}${subtopic ? ` — ${subtopic}` : ''}
${questionText ? `- Exam Question: ${questionText}\n` : ''}- Category Hint: ${classification.category}
- Reference Textbook: ${textbookTitle || 'Standard Curriculum'}${contextExcerpt}

STRICT TECHNICAL RULES:
1. Choose accurate engineering symbols for each component from: ${allowedSymbolsList}.
   - For electrical/electronic circuits: use "voltage_source", "resistor", "capacitor", "inductor", "diode", "transistor", "switch", "ground", "logic_and", "logic_or", "logic_not", "node_junction".
   - For electrical machines (DC motor/generator, induction motor, transformer): use "field_winding", "motor_armature", "commutator", "brush", "shaft", "transformer_core".
   - For mechanical systems: use "piston", "cylinder", "gear", "shaft", "block".
   - For civil structures: use "beam", "support_pin", "support_roller", "load_arrow".
   - For CS/IT/general: use "block", "database", "oval", "diamond".
2. Include 4 to 8 key components with exact technical names, functions, positions, and interactions.
3. Include accurate directed connections ("from" -> "to") with "signalType": "current | magnetic_flux | mechanical_force | data | fluid".
4. Provide 3 to 5 "workingPrincipleSteps" explaining how the complete system works step by step, naming "activeComponentIds" for each step so the student can animate the working principle!
5. Provide "importantObservations" (3-5 exam-critical points).

Return ONLY valid JSON:
{
  "requiresDiagram": true,
  "diagramCategory": "${classification.category}",
  "title": "Clear technical diagram title",
  "availableViews": ${JSON.stringify(classification.suggestedViews)},
  "components": [
    {
      "id": "c1",
      "name": "Component Name",
      "symbolType": "block",
      "function": "What it does technically",
      "position": "Where it sits in the system",
      "interaction": "How it interacts with connected parts",
      "callout": "1"
    }
  ],
  "connections": [
    {
      "from": "c1",
      "to": "c2",
      "label": "Current / Signal / Force",
      "flowDirection": "forward",
      "signalType": "current | magnetic_flux | mechanical_force | data | fluid"
    }
  ],
  "workingPrincipleSteps": [
    {
      "stepNumber": 1,
      "title": "Step Title",
      "description": "Clear step-by-step physical or logical working explanation",
      "activeComponentIds": ["c1", "c2"]
    }
  ],
  "importantObservations": ["Observation 1", "Observation 2", "Observation 3"]
}`;

      const response = await generateWithTimeout({
        contents: prompt,
        config: { responseMimeType: 'application/json' },
        timeoutMs: 28000,
      });

      const parsed = safeParseJson(response.text);
      if (parsed && Array.isArray(parsed.components) && parsed.components.length >= 2) {
        const rawDiagram = {
          requiresDiagram: true,
          diagramCategory: String(parsed.diagramCategory || classification.category),
          title: String(parsed.title || `${subtopic || topic} — Technical Diagram`),
          availableViews:
            Array.isArray(parsed.availableViews) && parsed.availableViews.length > 0
              ? parsed.availableViews.map(String).slice(0, 6)
              : classification.suggestedViews,
          components: parsed.components.slice(0, 10),
          connections: Array.isArray(parsed.connections) ? parsed.connections.slice(0, 16) : [],
          workingPrincipleSteps: Array.isArray(parsed.workingPrincipleSteps)
            ? parsed.workingPrincipleSteps.slice(0, 6).map((st, idx) => ({
                stepNumber: Number(st.stepNumber || idx + 1),
                title: String(st.title || `Step ${idx + 1}`),
                description: String(st.description || ''),
                activeComponentIds: Array.isArray(st.activeComponentIds) ? st.activeComponentIds.map(String) : [],
              }))
            : [],
          importantObservations: Array.isArray(parsed.importantObservations)
            ? parsed.importantObservations.slice(0, 6).map(String)
            : [],
          sourceAttribution: {
            isAiGenerated: true,
            textbookVerified: Boolean(textbookRef?.found),
            bookTitle: textbookRef?.bookTitle || textbookTitle || '',
            chapterTitle: textbookRef?.chapterTitle || '',
            pageNumber: textbookRef?.pageNumber || null,
            note: textbookRef?.message || 'AI-generated original technical diagram (verify against prescribed textbook).',
          },
        };

        const validated = validateTechnicalDiagram(rawDiagram);
        return validated.diagram;
      }
    } catch (err) {
      console.warn('Technical diagram generation failed:', err.message);
    }
  }

  return { requiresDiagram: false, diagramCategory: 'none' };
}

module.exports = {
  classifyDiagramRequirement,
  retrieveOrExtractTextbookDiagram,
  validateTechnicalDiagram,
  generateTechnicalDiagram,
};
